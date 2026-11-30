import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    RiRefreshLine,
    RiSparklingLine,
    RiExternalLinkLine,
} from 'react-icons/ri';
import PageHeader from '../../components/page-header';
import EmptyState from '../../components/empty-state';
import LawmakerFilters from '../../components/lawmaker-filters';
import ParliamentarianCard from '../../components/parliamentarian-card';
import { ParliamentarianCardSkeleton, SkeletonBlock } from '../../components/skeleton';
import Pagination from '../../components/pagination';
import { lawmakersService } from '../../services/lawmakers-service';
import { auditCourtService } from '../../services/audit-court-service';
import { chatService } from '../../services/chat-service';
import { useApp } from '../../context/AppContext';
import { useToast } from '../../context/useToast';
import './style.css';

const ITEMS_PER_PAGE = 6;

const INITIAL_FILTERS = {
    search: '',
    chamber: '',
    state: '',
    party: '',
    sort: 'name_asc',
};

export default function LawmakersPage() {
    const navigate = useNavigate();
    const toast = useToast();
    const { isAdmin = false } = useApp() || {};

    const [activeSection, setActiveSection] = useState('mandates');

    // Mandates state
    const [mandateSource, setMandateSource] = useState('local');
    const [filters, setFilters] = useState(INITIAL_FILTERS);
    const [currentPage, setCurrentPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [data, setData] = useState([]);
    const [totalElements, setTotalElements] = useState(0);
    const [reloadTick, setReloadTick] = useState(0);
    const [syncingCamara, setSyncingCamara] = useState(false);

    // Legislative Bills & Propositions state
    const [billSource, setBillSource] = useState('local');
    const [billQuery, setBillQuery] = useState('');
    const [billType, setBillType] = useState('PL');
    const [billYear, setBillYear] = useState('');
    const [bills, setBills] = useState([]);
    const [billsLoading, setBillsLoading] = useState(false);
    const [billsError, setBillsError] = useState(null);
    const [billExplanations, setBillExplanations] = useState({});
    const [explainingBillKey, setExplainingBillKey] = useState(null);

    // Audit Court (TCU / TCE) state
    const [auditView, setAuditView] = useState('summary');
    const [auditQuery, setAuditQuery] = useState('');
    const [auditSummary, setAuditSummary] = useState(null);
    const [auditProcesses, setAuditProcesses] = useState([]);
    const [irregularAccounts, setIrregularAccounts] = useState([]);
    const [auditLoading, setAuditLoading] = useState(false);
    const [auditError, setAuditError] = useState(null);

    const handleFilterChange = useCallback((field, value) => {
        setFilters((prev) => ({ ...prev, [field]: value }));
        setCurrentPage(1);
    }, []);

    const handleResetFilters = useCallback(() => {
        setFilters(INITIAL_FILTERS);
        setCurrentPage(1);
    }, []);

    useEffect(() => {
        if (activeSection !== 'mandates') return undefined;
        let isCancelled = false;

        async function fetchLawmakers() {
            setLoading(true);
            setError(null);
            try {
                if (mandateSource === 'camara') {
                    const list = await lawmakersService.getCamaraDeputies({
                        nome: filters.search,
                        uf: filters.state,
                        partido: filters.party,
                    });
                    if (!isCancelled) {
                        const start = (currentPage - 1) * ITEMS_PER_PAGE;
                        setTotalElements(list.length);
                        setData(list.slice(start, start + ITEMS_PER_PAGE));
                    }
                } else if (mandateSource === 'senado') {
                    const list = await lawmakersService.getSenadoSenators({
                        uf: filters.state,
                        partido: filters.party,
                    });
                    const filtered = filters.search
                        ? list.filter((item) =>
                              (item.name || '').toLowerCase().includes(filters.search.toLowerCase())
                          )
                        : list;
                    if (!isCancelled) {
                        const start = (currentPage - 1) * ITEMS_PER_PAGE;
                        setTotalElements(filtered.length);
                        setData(filtered.slice(start, start + ITEMS_PER_PAGE));
                    }
                } else {
                    const result = await lawmakersService.getLawmakers(filters, {
                        page: currentPage,
                        limit: ITEMS_PER_PAGE,
                    });
                    if (!isCancelled) {
                        setData(result.items || []);
                        setTotalElements(result.totalElements || 0);
                    }
                }
            } catch (err) {
                if (!isCancelled) {
                    setError(err?.message || 'Não foi possível consultar a lista de parlamentares.');
                    setData([]);
                    setTotalElements(0);
                }
            } finally {
                if (!isCancelled) {
                    setLoading(false);
                }
            }
        }

        fetchLawmakers();

        return () => {
            isCancelled = true;
        };
    }, [activeSection, mandateSource, filters, currentPage, reloadTick]);

    const loadBills = useCallback(async () => {
        setBillsLoading(true);
        setBillsError(null);
        try {
            const parsedYear = /^\d{4}$/.test(billYear.trim()) ? Number(billYear.trim()) : undefined;
            if (billSource === 'camara') {
                const list = await lawmakersService.getCamaraPropositions({
                    siglaTipo: billType,
                    ano: parsedYear,
                    ementa: billQuery,
                });
                setBills(list);
            } else if (billSource === 'senado') {
                const list = await lawmakersService.getSenadoMatters({
                    sigla: billType,
                    ano: parsedYear,
                });
                const filtered = billQuery.trim()
                    ? list.filter(
                          (item) =>
                              (item.summary || '').toLowerCase().includes(billQuery.toLowerCase()) ||
                              (item.code || '').toLowerCase().includes(billQuery.toLowerCase())
                      )
                    : list;
                setBills(filtered);
            } else {
                const res = await lawmakersService.getBills({
                    q: billQuery,
                    page: 0,
                    size: 30,
                });
                setBills(res.items || []);
            }
        } catch (err) {
            setBillsError(err?.message || 'Não foi possível consultar as proposições legislativas.');
            setBills([]);
        } finally {
            setBillsLoading(false);
        }
    }, [billSource, billType, billYear, billQuery]);

    useEffect(() => {
        if (activeSection !== 'bills') return undefined;
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) {
                loadBills();
            }
        });
        return () => {
            cancelled = true;
        };
    }, [activeSection, billSource, billType, loadBills]);

    const loadAuditData = useCallback(async (queryText = '') => {
        setAuditLoading(true);
        setAuditError(null);
        try {
            const [summaryRes, processesRes, accountsRes] = await Promise.allSettled([
                auditCourtService.getSummary(queryText),
                auditCourtService.getProcesses({ subject: queryText, limit: 20 }),
                auditCourtService.getIrregularAccounts({ name: queryText }),
            ]);

            if (summaryRes.status === 'fulfilled' && summaryRes.value) {
                setAuditSummary(summaryRes.value);
            }
            setAuditProcesses(
                processesRes.status === 'fulfilled' && Array.isArray(processesRes.value)
                    ? processesRes.value
                    : summaryRes.value?.processes || []
            );
            setIrregularAccounts(
                accountsRes.status === 'fulfilled' && Array.isArray(accountsRes.value)
                    ? accountsRes.value
                    : summaryRes.value?.irregularAccounts || []
            );
        } catch (err) {
            setAuditError(err?.message || 'Não foi possível consultar os registros do Tribunal de Contas.');
        } finally {
            setAuditLoading(false);
        }
    }, []);

    useEffect(() => {
        if (activeSection !== 'audit') return undefined;
        let cancelled = false;
        Promise.resolve().then(() => {
            if (!cancelled) {
                loadAuditData(auditQuery);
            }
        });
        return () => {
            cancelled = true;
        };
    }, [activeSection]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleSyncCamara = async () => {
        setSyncingCamara(true);
        try {
            const res = await lawmakersService.syncCamaraDeputies({
                uf: filters.state || undefined,
                limit: 50,
            });
            if (res?.status === 'SUCCESS') {
                toast?.success?.(
                    `Base sincronizada: ${res.createdCount || 0} novos e ${res.updatedCount || 0} atualizados.`
                );
                setReloadTick((t) => t + 1);
            } else {
                toast?.info?.(res?.message || 'Sincronização executada.');
            }
        } catch (err) {
            toast?.error?.(err?.message || 'Não foi possível sincronizar os dados da Câmara.');
        } finally {
            setSyncingCamara(false);
        }
    };

    const handleExplainBill = async (bill) => {
        const key = `${bill.source || 'LOCAL'}-${bill.id || bill.code}`;
        if (billExplanations[key]) {
            setBillExplanations((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            return;
        }

        setExplainingBillKey(key);
        try {
            const res = await chatService.explainBill({
                billCode: bill.code,
                ementa: bill.summary,
                author: bill.authorName || bill.title,
                theme: bill.status || 'Processo Legislativo',
            });
            setBillExplanations((prev) => ({
                ...prev,
                [key]: res,
            }));
        } catch (err) {
            toast?.error?.(err?.message || 'Não foi possível traduzir esta proposição agora.');
        } finally {
            setExplainingBillKey(null);
        }
    };

    const totalPages = Math.ceil(totalElements / ITEMS_PER_PAGE);

    return (
        <div className="lawmakers-page-container">
            <PageHeader
                badgeText="Transparência Pública"
                title="Diretório Legislativo e Controle Externo"
                description="Consulte mandatos da Câmara e do Senado, acompanhe proposições legislativas e verifique processos no Tribunal de Contas."
                rightSlot={
                    isAdmin ? (
                        <button
                            type="button"
                            className="lawmakers-sync-btn"
                            onClick={handleSyncCamara}
                            disabled={syncingCamara}
                        >
                            <RiRefreshLine size={16} aria-hidden="true" />
                            <span>
                                {syncingCamara ? 'Sincronizando...' : 'Sincronizar Câmara'}
                            </span>
                        </button>
                    ) : null
                }
            />

            <div className="transparency-tabs-bar" role="tablist" aria-label="Módulos de transparência">
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeSection === 'mandates'}
                    className={`transparency-tab-btn ${activeSection === 'mandates' ? 'is-active' : ''}`}
                    onClick={() => setActiveSection('mandates')}
                >
                    Parlamentares
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeSection === 'bills'}
                    className={`transparency-tab-btn ${activeSection === 'bills' ? 'is-active' : ''}`}
                    onClick={() => setActiveSection('bills')}
                >
                    Projetos e Matérias
                </button>
                <button
                    type="button"
                    role="tab"
                    aria-selected={activeSection === 'audit'}
                    className={`transparency-tab-btn ${activeSection === 'audit' ? 'is-active' : ''}`}
                    onClick={() => setActiveSection('audit')}
                >
                    Tribunal de Contas (TCU / TCE)
                </button>
            </div>

            {activeSection === 'mandates' && (
                <>
                    <div className="source-selector-row" role="group" aria-label="Fonte dos dados parlamentares">
                        <span className="source-selector-label">Fonte de consulta:</span>
                        <button
                            type="button"
                            className={`source-pill-btn ${mandateSource === 'local' ? 'is-active' : ''}`}
                            onClick={() => {
                                setMandateSource('local');
                                setCurrentPage(1);
                            }}
                        >
                            Base consolidada
                        </button>
                        <button
                            type="button"
                            className={`source-pill-btn ${mandateSource === 'camara' ? 'is-active' : ''}`}
                            onClick={() => {
                                setMandateSource('camara');
                                setCurrentPage(1);
                            }}
                        >
                            Câmara em tempo real
                        </button>
                        <button
                            type="button"
                            className={`source-pill-btn ${mandateSource === 'senado' ? 'is-active' : ''}`}
                            onClick={() => {
                                setMandateSource('senado');
                                setCurrentPage(1);
                            }}
                        >
                            Senado em tempo real
                        </button>
                    </div>

                    <LawmakerFilters
                        filters={filters}
                        onFilterChange={handleFilterChange}
                        onResetFilters={handleResetFilters}
                        totalResults={totalElements}
                    />

                    <section className="lawmakers-grid-section" aria-label="Lista de parlamentares">
                        {loading ? (
                            <div className="lawmakers-cards-grid" role="status" aria-label="Carregando parlamentares">
                                {Array.from({ length: ITEMS_PER_PAGE }).map((_, idx) => (
                                    <ParliamentarianCardSkeleton key={idx} />
                                ))}
                            </div>
                        ) : error ? (
                            <EmptyState
                                title="Erro ao consultar parlamentares"
                                description={error}
                                actionText="Tentar novamente"
                                onAction={() => setReloadTick((prev) => prev + 1)}
                            />
                        ) : data.length === 0 ? (
                            <EmptyState
                                title="Nenhum parlamentar encontrado"
                                description="Altere os termos da busca ou limpe os filtros selecionados."
                                actionText="Limpar filtros"
                                onAction={handleResetFilters}
                            />
                        ) : (
                            <div className="lawmakers-cards-grid">
                                {data.map((lawmaker) => (
                                    <ParliamentarianCard
                                        key={`${mandateSource}-${lawmaker.id}`}
                                        lawmaker={lawmaker}
                                        onView={() => {
                                            if (mandateSource === 'local') {
                                                navigate(`/lawmakers/${lawmaker.id}`);
                                            } else {
                                                navigate('/chat', {
                                                    state: {
                                                        initialPrompt: `Apresente informações sobre a atuação parlamentar de ${lawmaker.name} (${lawmaker.party}/${lawmaker.state}).`,
                                                    },
                                                });
                                            }
                                        }}
                                    />
                                ))}
                            </div>
                        )}
                    </section>

                    {!loading && totalPages > 1 && (
                        <footer className="lawmakers-pagination-footer">
                            <Pagination
                                currentPage={currentPage}
                                totalPages={totalPages}
                                onPageChange={setCurrentPage}
                            />
                        </footer>
                    )}
                </>
            )}

            {activeSection === 'bills' && (
                <section className="transparency-panel" aria-label="Projetos de Lei e Matérias Legislativas">
                    <div className="panel-controls-bar">
                        <div className="source-selector-row">
                            <span className="source-selector-label">Origem:</span>
                            <button
                                type="button"
                                className={`source-pill-btn ${billSource === 'local' ? 'is-active' : ''}`}
                                onClick={() => setBillSource('local')}
                            >
                                Base Huari
                            </button>
                            <button
                                type="button"
                                className={`source-pill-btn ${billSource === 'camara' ? 'is-active' : ''}`}
                                onClick={() => setBillSource('camara')}
                            >
                                Câmara dos Deputados
                            </button>
                            <button
                                type="button"
                                className={`source-pill-btn ${billSource === 'senado' ? 'is-active' : ''}`}
                                onClick={() => setBillSource('senado')}
                            >
                                Senado Federal
                            </button>
                        </div>

                        <form
                            className="panel-search-form"
                            onSubmit={(e) => {
                                e.preventDefault();
                                loadBills();
                            }}
                        >
                            {billSource !== 'local' && (
                                <>
                                    <select
                                        className="panel-select-input"
                                        value={billType}
                                        onChange={(e) => setBillType(e.target.value)}
                                        aria-label="Tipo de proposição"
                                    >
                                        <option value="PL">PL</option>
                                        <option value="PEC">PEC</option>
                                        <option value="PLP">PLP</option>
                                        <option value="MPV">MPV</option>
                                    </select>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        className="panel-year-input tabular-nums"
                                        placeholder="Ano (ex.: 2026)"
                                        value={billYear}
                                        onChange={(e) => setBillYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                        aria-label="Ano da proposição"
                                    />
                                </>
                            )}
                            <input
                                type="search"
                                className="panel-text-input"
                                placeholder="Filtrar por tema, palavra-chave ou código..."
                                value={billQuery}
                                onChange={(e) => setBillQuery(e.target.value)}
                                aria-label="Buscar projeto de lei"
                            />
                            <button type="submit" className="panel-submit-btn" disabled={billsLoading}>
                                Consultar
                            </button>
                        </form>
                    </div>

                    {billsLoading ? (
                        <div className="panel-skeleton-stack" role="status" aria-label="Carregando proposições">
                            <SkeletonBlock width="100%" height="116px" style={{ borderRadius: '12px' }} />
                            <SkeletonBlock width="100%" height="116px" style={{ borderRadius: '12px' }} />
                            <SkeletonBlock width="100%" height="116px" style={{ borderRadius: '12px' }} />
                        </div>
                    ) : billsError ? (
                        <EmptyState
                            title="Não foi possível carregar as proposições"
                            description={billsError}
                            actionText="Tentar novamente"
                            onAction={loadBills}
                        />
                    ) : bills.length === 0 ? (
                        <EmptyState
                            title="Nenhuma proposição localizada"
                            description="Altere a palavra-chave, o ano ou consulte outra origem legislativa."
                        />
                    ) : (
                        <div className="bills-list-grid">
                            {bills.map((bill) => {
                                const billKey = `${bill.source || 'LOCAL'}-${bill.id || bill.code}`;
                                const explanation = billExplanations[billKey];
                                const isExplaining = explainingBillKey === billKey;

                                return (
                                    <article key={billKey} className="bill-record-card">
                                        <div className="bill-record-header">
                                            <div>
                                                <span className="bill-record-code">{bill.code}</span>
                                                {bill.title && bill.title !== bill.code && (
                                                    <h3 className="bill-record-title">{bill.title}</h3>
                                                )}
                                            </div>
                                            <span className="bill-record-status">{bill.status || 'Em tramitação'}</span>
                                        </div>

                                        <p className="bill-record-summary">{bill.summary}</p>

                                        <div className="bill-record-actions">
                                            <button
                                                type="button"
                                                className="btn-explain-inline"
                                                onClick={() => handleExplainBill(bill)}
                                                disabled={isExplaining}
                                            >
                                                <RiSparklingLine size={15} aria-hidden="true" />
                                                <span>
                                                    {isExplaining
                                                        ? 'Traduzindo ementa...'
                                                        : explanation
                                                          ? 'Ocultar tradução'
                                                          : 'Explicar em linguagem simples'}
                                                </span>
                                            </button>

                                            {bill.authorId && (
                                                <button
                                                    type="button"
                                                    className="btn-link-inline"
                                                    onClick={() => navigate(`/lawmakers/${bill.authorId}`)}
                                                >
                                                    <span>Ver autor: {bill.authorName || `#${bill.authorId}`}</span>
                                                </button>
                                            )}

                                            {bill.urlDetalhes && (
                                                <a
                                                    href={bill.urlDetalhes}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="btn-link-inline"
                                                >
                                                    <span>Texto oficial</span>
                                                    <RiExternalLinkLine size={14} />
                                                </a>
                                            )}
                                        </div>

                                        {explanation && (
                                            <div className="bill-explanation-panel">
                                                <p className="bill-explanation-main">
                                                    {explanation.simplifiedExplanation}
                                                </p>
                                                {explanation.practicalImpacts && (
                                                    <p className="bill-explanation-note">
                                                        <strong>Impacto prático:</strong> {explanation.practicalImpacts}
                                                    </p>
                                                )}
                                                {Array.isArray(explanation.pointsInFavor) &&
                                                    explanation.pointsInFavor.length > 0 && (
                                                        <p className="bill-explanation-note">
                                                            <strong>Argumentos favoráveis:</strong>{' '}
                                                            {explanation.pointsInFavor.join('. ')}.
                                                        </p>
                                                    )}
                                                {Array.isArray(explanation.pointsAgainst) &&
                                                    explanation.pointsAgainst.length > 0 && (
                                                        <p className="bill-explanation-note">
                                                            <strong>Pontos de atenção:</strong>{' '}
                                                            {explanation.pointsAgainst.join('. ')}.
                                                        </p>
                                                    )}
                                            </div>
                                        )}
                                    </article>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {activeSection === 'audit' && (
                <section className="transparency-panel" aria-label="Tribunal de Contas da União e TCE">
                    <div className="panel-controls-bar">
                        <div className="source-selector-row">
                            <span className="source-selector-label">Recorte:</span>
                            <button
                                type="button"
                                className={`source-pill-btn ${auditView === 'summary' ? 'is-active' : ''}`}
                                onClick={() => setAuditView('summary')}
                            >
                                Visão consolidada
                            </button>
                            <button
                                type="button"
                                className={`source-pill-btn ${auditView === 'processes' ? 'is-active' : ''}`}
                                onClick={() => setAuditView('processes')}
                            >
                                Processos ({auditProcesses.length})
                            </button>
                            <button
                                type="button"
                                className={`source-pill-btn ${auditView === 'irregular' ? 'is-active' : ''}`}
                                onClick={() => setAuditView('irregular')}
                            >
                                Contas irregulares ({irregularAccounts.length})
                            </button>
                        </div>

                        <form
                            className="panel-search-form"
                            onSubmit={(e) => {
                                e.preventDefault();
                                loadAuditData(auditQuery);
                            }}
                        >
                            <input
                                type="search"
                                className="panel-text-input"
                                placeholder="Buscar por assunto, órgão, responsável ou CPF/CNPJ..."
                                value={auditQuery}
                                onChange={(e) => setAuditQuery(e.target.value)}
                                aria-label="Consultar Tribunal de Contas"
                            />
                            <button type="submit" className="panel-submit-btn" disabled={auditLoading}>
                                Consultar TCU
                            </button>
                        </form>
                    </div>

                    {auditSummary && (
                        <div className="audit-status-bar">
                            <div className="audit-status-meta">
                                <strong>{auditSummary.provider}</strong>
                                <span>{auditSummary.message}</span>
                            </div>
                            <span
                                className={`audit-status-tag ${
                                    auditSummary.status === 'ONLINE' ? 'is-online' : 'is-degraded'
                                }`}
                            >
                                {auditSummary.status === 'ONLINE' ? 'Serviço online' : 'Modo contingência'}
                            </span>
                        </div>
                    )}

                    {auditLoading ? (
                        <div className="panel-skeleton-stack" role="status" aria-label="Consultando Tribunal de Contas">
                            <SkeletonBlock width="100%" height="96px" style={{ borderRadius: '12px' }} />
                            <SkeletonBlock width="100%" height="96px" style={{ borderRadius: '12px' }} />
                        </div>
                    ) : auditError ? (
                        <EmptyState
                            title="Não foi possível consultar o Tribunal de Contas"
                            description={auditError}
                            actionText="Tentar novamente"
                            onAction={() => loadAuditData(auditQuery)}
                        />
                    ) : (
                        <div className="audit-sections-stack">
                            {(auditView === 'summary' || auditView === 'processes') && (
                                <div className="audit-group-block">
                                    <h2 className="audit-group-title">Processos de fiscalização e auditoria</h2>
                                    {auditProcesses.length === 0 ? (
                                        <p className="audit-empty-note">
                                            Nenhum processo retornado para o filtro atual na base do Tribunal de Contas.
                                        </p>
                                    ) : (
                                        <div className="audit-records-grid">
                                            {auditProcesses.map((proc) => (
                                                <article key={proc.id} className="audit-record-card">
                                                    <div className="audit-record-top">
                                                        <strong className="audit-record-code tabular-nums">
                                                            {proc.processNumber}
                                                        </strong>
                                                        <span className="audit-record-badge">{proc.status}</span>
                                                    </div>
                                                    <p className="audit-record-subject">{proc.subject}</p>
                                                    <div className="audit-record-meta">
                                                        <span>Órgão: {proc.organ}</span>
                                                        <span>Relatoria: {proc.relator}</span>
                                                        {proc.decisionYear && (
                                                            <span className="tabular-nums">Ano: {proc.decisionYear}</span>
                                                        )}
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {(auditView === 'summary' || auditView === 'irregular') && (
                                <div className="audit-group-block">
                                    <h2 className="audit-group-title">Registro de contas julgadas irregulares</h2>
                                    {irregularAccounts.length === 0 ? (
                                        <p className="audit-empty-note">
                                            Nenhum registro de conta julgada irregular localizado para o termo pesquisado.
                                        </p>
                                    ) : (
                                        <div className="audit-records-grid">
                                            {irregularAccounts.map((acc) => (
                                                <article key={acc.id} className="audit-record-card">
                                                    <div className="audit-record-top">
                                                        <strong className="audit-record-code">
                                                            {acc.responsibleName}
                                                        </strong>
                                                        {acc.deliberationNumber && (
                                                            <span className="audit-record-badge tabular-nums">
                                                                Acórdão {acc.deliberationNumber}
                                                            </span>
                                                        )}
                                                    </div>
                                                    <p className="audit-record-subject">{acc.roleOrTitle}</p>
                                                    <div className="audit-record-meta">
                                                        {acc.processNumber && (
                                                            <span className="tabular-nums">Processo: {acc.processNumber}</span>
                                                        )}
                                                        {acc.deliberationDate && (
                                                            <span className="tabular-nums">Julgamento: {acc.deliberationDate}</span>
                                                        )}
                                                        {acc.documentNumber && (
                                                            <span className="tabular-nums">Doc.: {acc.documentNumber}</span>
                                                        )}
                                                    </div>
                                                </article>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
