import { useState, useEffect } from "react";
import PropTypes from "prop-types";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
    RiSparklingLine,
    RiArrowLeftLine,
    RiAddLine,
    RiCheckLine,
    RiDownloadLine,
    RiRefreshLine,
} from "react-icons/ri";
import { lawmakersService } from "../../services/lawmakers-service";
import { auditCourtService } from "../../services/audit-court-service";
import { chatService } from "../../services/chat-service";
import { useApp } from "../../context/AppContext";
import { useToast } from "../../context/useToast";
import { exportExpensesToCsv } from "../../utils/csv-export";
import Avatar from "../../components/avatar";
import Badge from "../../components/badge";
import EmptyState from "../../components/empty-state";
import "./style.css";

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
});

export default function ParliamentarianAnalysis({ lawmaker: propLawmaker }) {
    const { id } = useParams();
    const navigate = useNavigate();
    const toast = useToast();
    const { bookmarkedLawmakerIds = [], toggleBookmark } = useApp() || {};

    const [fetchedLawmaker, setFetchedLawmaker] = useState(null);
    const [loading, setLoading] = useState(!propLawmaker);
    const [notFound, setNotFound] = useState(false);
    const [selectedQuotaYear, setSelectedQuotaYear] = useState("");
    const [billExplanations, setBillExplanations] = useState({});
    const [explainingBillId, setExplainingBillId] = useState(null);
    const [loadingLiveExpenses, setLoadingLiveExpenses] = useState(false);
    const [auditSummary, setAuditSummary] = useState(null);
    const [loadingAudit, setLoadingAudit] = useState(false);

    const lawmaker = propLawmaker || fetchedLawmaker;

    useEffect(() => {
        if (propLawmaker || !id) {
            return undefined;
        }

        let isMounted = true;

        async function loadLawmaker() {
            setLoading(true);
            try {
                const data = await lawmakersService.getLawmakerById(id);
                if (!isMounted) return;
                if (data) {
                    setFetchedLawmaker(data);
                    const years = Object.keys(data.expensesByYear || {});
                    setSelectedQuotaYear(years[0] || "");
                    setNotFound(false);

                    setLoadingAudit(true);
                    auditCourtService
                        .getSummary(data.name)
                        .then((summary) => {
                            if (isMounted) setAuditSummary(summary);
                        })
                        .catch(() => {})
                        .finally(() => {
                            if (isMounted) setLoadingAudit(false);
                        });
                } else {
                    setFetchedLawmaker(null);
                    setNotFound(true);
                }
            } catch (err) {
                console.error("Falha ao carregar detalhes do parlamentar", err);
                if (isMounted) {
                    setNotFound(true);
                }
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        }

        loadLawmaker();

        return () => {
            isMounted = false;
        };
    }, [id, propLawmaker]);

    const isRecordNotFound = notFound || (!propLawmaker && !id);

    if (loading) {
        return (
            <div className="analysis-page-container">
                <Link to="/lawmakers" className="analysis-back-link">
                    <RiArrowLeftLine size={18} aria-hidden="true" />
                    <span>Voltar para parlamentares</span>
                </Link>
                <div className="analysis-loading-state" role="status">
                    <div className="loading-spinner" />
                    <p>Carregando dados do mandato...</p>
                </div>
            </div>
        );
    }

    if (isRecordNotFound || !lawmaker) {
        return (
            <div className="analysis-page-container">
                <Link to="/lawmakers" className="analysis-back-link">
                    <RiArrowLeftLine size={18} aria-hidden="true" />
                    <span>Voltar para parlamentares</span>
                </Link>
                <EmptyState
                    title="Parlamentar não encontrado"
                    description="Não encontramos nenhum mandato correspondente a este identificador."
                    actionText="Ver diretório completo"
                    onAction={() => navigate("/lawmakers")}
                />
            </div>
        );
    }

    const isBookmarked = bookmarkedLawmakerIds.includes(Number(lawmaker.id));
    const availableYears = Object.keys(lawmaker.expensesByYear || lawmaker.quotaExpenses || {});
    const activeYear =
        selectedQuotaYear && availableYears.includes(selectedQuotaYear)
            ? selectedQuotaYear
            : availableYears[0] || "";

    const rawCategoryExpenses = activeYear
        ? lawmaker.expensesByYear?.[activeYear] || lawmaker.quotaExpenses?.[activeYear] || []
        : [];

    const expenses = rawCategoryExpenses.map((expense) => ({
        category: expense.title || expense.category || "Despesa de mandato",
        amount: expense.amount || "R$ 0,00",
        percentage: expense.percentage || 0,
        tone: (expense.tone || "medium").replace(/^tone-/, ""),
    }));

    const bills = Array.isArray(lawmaker.bills) ? lawmaker.bills : [];
    const canFetchLiveCamara =
        Boolean(lawmaker.externalId) && lawmaker.chamber !== "FEDERAL_SENATE";

    const handleFetchLiveCamaraExpenses = async () => {
        if (!lawmaker.externalId) return;
        setLoadingLiveExpenses(true);
        try {
            const live = await lawmakersService.getCamaraDeputyExpenses(lawmaker.externalId);
            const years = Object.keys(live.expensesByYear || {});
            if (years.length > 0) {
                setFetchedLawmaker((prev) => ({
                    ...(prev || lawmaker),
                    expensesByYear: live.expensesByYear,
                    quotaExpenses: live.expensesByYear,
                    expenseRecords: live.formattedRows,
                    expensesCount: live.formattedRows.length,
                    totalExpenses: live.grandTotal,
                    totalExpensesFormatted: currencyFormatter.format(live.grandTotal),
                }));
                setSelectedQuotaYear(years[0]);
                toast?.success?.("Despesas atualizadas diretamente da Câmara dos Deputados.");
            } else {
                toast?.info?.("A API da Câmara não retornou novos lançamentos para este deputado.");
            }
        } catch (err) {
            toast?.error?.(err?.message || "Não foi possível consultar a API da Câmara agora.");
        } finally {
            setLoadingLiveExpenses(false);
        }
    };

    const handleAskAi = () => {
        navigate("/chat", {
            state: {
                initialPrompt: `Explique o histórico de despesas CEAP e projetos de ${lawmaker.name} (${lawmaker.party}/${lawmaker.state}).`,
            },
        });
    };

    const handleExplainBill = async (bill) => {
        const key = bill.id || bill.code;
        if (billExplanations[key]) {
            setBillExplanations((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            return;
        }

        setExplainingBillId(key);
        try {
            const res = await chatService.explainBill({
                billCode: bill.code,
                ementa: bill.summary,
                author: lawmaker.name,
                theme: bill.title,
            });
            setBillExplanations((prev) => ({
                ...prev,
                [key]: res,
            }));
        } catch (err) {
            toast?.error?.(err?.message || "Não foi possível gerar a explicação deste projeto agora.");
        } finally {
            setExplainingBillId(null);
        }
    };

    const handleExportCsv = () => {
        const detailedForYear = Array.isArray(lawmaker.expenseRecords)
            ? lawmaker.expenseRecords.filter((rec) => !activeYear || rec.yearKey === activeYear)
            : [];
        const rowsToExport =
            detailedForYear.length > 0
                ? detailedForYear.map((rec) => ({
                      date: rec.date,
                      category: rec.category,
                      supplier: rec.supplier,
                      amount: rec.amountFormatted,
                      percentage: rec.percentage,
                  }))
                : rawCategoryExpenses;

        const success = exportExpensesToCsv({
            expenses: rowsToExport,
            lawmakerName: lawmaker?.name,
            year: activeYear || String(new Date().getFullYear()),
        });

        if (success) {
            toast?.success?.("Demonstrativo de despesas exportado em CSV.");
        } else {
            toast?.info?.("Não há lançamentos de despesas disponíveis para exportar.");
        }
    };

    const auditProcesses = auditSummary?.processes || [];
    const auditIrregular = auditSummary?.irregularAccounts || [];

    return (
        <div className="analysis-page-container">
            <Link to="/lawmakers" className="analysis-back-link">
                <RiArrowLeftLine size={18} aria-hidden="true" />
                <span>Voltar para parlamentares</span>
            </Link>

            <section className="analysis-profile-card" aria-label="Perfil do parlamentar">
                <Avatar
                    name={lawmaker.name}
                    src={lawmaker.avatar || "/images/default-avatar.png"}
                    fallbackSrc="/images/default-avatar.png"
                    size="xl"
                />

                <div className="analysis-profile-info">
                    <div className="analysis-name-row">
                        <h1 className="analysis-profile-name">{lawmaker.name}</h1>

                        <div className="analysis-badges">
                            <Badge variant="party">{lawmaker.party}</Badge>
                            <Badge variant="state">{lawmaker.state}</Badge>
                        </div>
                    </div>

                    <p className="analysis-profile-role">
                        {lawmaker.position || lawmaker.role} — {lawmaker.chamberLabel || "Congresso Nacional"}
                    </p>
                </div>

                <button
                    type="button"
                    className={`btn-follow-toggle ${isBookmarked ? "is-following" : ""}`}
                    onClick={() => toggleBookmark(lawmaker.id)}
                    aria-pressed={isBookmarked}
                    aria-label={isBookmarked ? `Remover ${lawmaker.name} dos salvos` : `Salvar ${lawmaker.name}`}
                >
                    {isBookmarked ? (
                        <>
                            <RiCheckLine size={18} aria-hidden="true" />
                            <span>Acompanhando</span>
                        </>
                    ) : (
                        <>
                            <RiAddLine size={18} aria-hidden="true" />
                            <span>Acompanhar</span>
                        </>
                    )}
                </button>
            </section>

            <section className="analysis-metrics-grid" aria-label="Resumo do mandato">
                <article className="analysis-metric-card">
                    <span className="metric-card-header">Casa legislativa</span>
                    <strong className="metric-card-value">
                        {lawmaker.chamber === "FEDERAL_SENATE" ? "Senado Federal" : "Câmara dos Deputados"}
                    </strong>
                    <p className="metric-card-subtext">
                        {lawmaker.externalId ? `Código oficial ${lawmaker.externalId}` : "Mandato em exercício"}
                    </p>
                </article>

                <article className="analysis-metric-card">
                    <span className="metric-card-header">Despesas CEAP registradas</span>
                    <strong className="metric-card-value tabular-nums">
                        {lawmaker.totalExpensesFormatted || lawmaker.expenses || "R$ 0,00"}
                    </strong>
                    <p className="metric-card-subtext">
                        {lawmaker.expensesCount > 0
                            ? `${lawmaker.expensesCount} lançamentos contabilizados`
                            : "Sem lançamentos registrados"}
                    </p>
                </article>

                <article className="analysis-metric-card">
                    <span className="metric-card-header">Projetos de Lei</span>
                    <strong className="metric-card-value tabular-nums">
                        {lawmaker.billsCount ?? bills.length}
                    </strong>
                    <p className="metric-card-subtext">Proposições de autoria vinculadas</p>
                </article>
            </section>

            <section
                className="analysis-section-card"
                aria-label="Prestação de contas da Cota Parlamentar (CEAP)"
            >
                <header className="analysis-section-header">
                    <h2>Prestação de Contas (CEAP)</h2>

                    <div className="analysis-section-actions">
                        {canFetchLiveCamara && (
                            <button
                                type="button"
                                className="btn-secondary-action"
                                onClick={handleFetchLiveCamaraExpenses}
                                disabled={loadingLiveExpenses}
                            >
                                <RiRefreshLine size={15} aria-hidden="true" />
                                <span>
                                    {loadingLiveExpenses ? "Consultando Câmara..." : "Atualizar da Câmara"}
                                </span>
                            </button>
                        )}

                        <button
                            type="button"
                            className="btn-export-csv"
                            onClick={handleExportCsv}
                            title="Exportar demonstrativo de despesas em CSV"
                            aria-label="Exportar gastos em CSV"
                            disabled={expenses.length === 0}
                        >
                            <RiDownloadLine size={15} aria-hidden="true" />
                            <span>Exportar CSV</span>
                        </button>

                        {availableYears.length > 0 && (
                            <select
                                className="analysis-quota-select"
                                value={activeYear}
                                onChange={(e) => setSelectedQuotaYear(e.target.value)}
                                aria-label="Selecionar ano das despesas CEAP"
                            >
                                {availableYears.map((yr) => (
                                    <option key={yr} value={yr}>
                                        {yr}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>
                </header>

                {expenses.length === 0 ? (
                    <p className="analysis-empty-note">
                        Ainda não há notas fiscais ou reembolsos da CEAP registrados para este mandato na base atual.
                    </p>
                ) : (
                    <div className="analysis-expenses-list">
                        {expenses.map((expense) => (
                            <div className="analysis-expense-item" key={expense.category}>
                                <div className="analysis-expense-top">
                                    <span className="expense-item-title">{expense.category}</span>
                                    <strong className="expense-item-amount tabular-nums">{expense.amount}</strong>
                                </div>

                                <div
                                    className="analysis-progress-bar-bg"
                                    role="progressbar"
                                    aria-label={expense.category}
                                    aria-valuenow={expense.percentage}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <div
                                        className={`analysis-progress-bar-fill tone-${expense.tone || "medium"}`}
                                        style={{ width: `${expense.percentage}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </section>

            <section
                className="analysis-section-card"
                aria-label="Projetos de Lei vinculados ao parlamentar"
            >
                <header className="analysis-section-header">
                    <h2>Projetos de Lei de Autoria</h2>
                </header>

                {bills.length === 0 ? (
                    <p className="analysis-empty-note">
                        Nenhum projeto de lei vinculado diretamente a este mandato até o momento.
                    </p>
                ) : (
                    <div className="analysis-votes-list">
                        {bills.map((bill) => {
                            const billKey = bill.id || bill.code;
                            const explanation = billExplanations[billKey];
                            const isExplaining = explainingBillId === billKey;

                            return (
                                <article className="analysis-vote-item" key={billKey}>
                                    <div className="analysis-vote-top">
                                        <h3 className="vote-item-title">
                                            {bill.code} — {bill.title}
                                        </h3>
                                        <span className="analysis-civic-tag">{bill.status}</span>
                                    </div>
                                    <p className="vote-item-desc">{bill.summary}</p>

                                    <div className="analysis-bill-actions">
                                        <button
                                            type="button"
                                            className="btn-explain-bill"
                                            onClick={() => handleExplainBill(bill)}
                                            disabled={isExplaining}
                                        >
                                            <RiSparklingLine size={15} aria-hidden="true" />
                                            <span>
                                                {isExplaining
                                                    ? "Traduzindo ementa..."
                                                    : explanation
                                                      ? "Ocultar explicação"
                                                      : "Explicar em linguagem simples"}
                                            </span>
                                        </button>
                                    </div>

                                    {explanation && (
                                        <div className="analysis-bill-explanation">
                                            <p>{explanation.simplifiedExplanation}</p>
                                            {explanation.practicalImpacts && (
                                                <p className="analysis-bill-impact">
                                                    <strong>Impacto prático:</strong> {explanation.practicalImpacts}
                                                </p>
                                            )}
                                            {Array.isArray(explanation.pointsInFavor) &&
                                                explanation.pointsInFavor.length > 0 && (
                                                    <p className="analysis-bill-impact">
                                                        <strong>Argumentos favoráveis:</strong>{" "}
                                                        {explanation.pointsInFavor.join(". ")}.
                                                    </p>
                                                )}
                                            {Array.isArray(explanation.pointsAgainst) &&
                                                explanation.pointsAgainst.length > 0 && (
                                                    <p className="analysis-bill-impact">
                                                        <strong>Pontos de atenção:</strong>{" "}
                                                        {explanation.pointsAgainst.join(". ")}.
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

            <section
                className="analysis-section-card"
                aria-label="Registros no Tribunal de Contas"
            >
                <header className="analysis-section-header">
                    <h2>Controle Externo — Tribunal de Contas (TCU / TCE)</h2>
                    {auditSummary?.status && (
                        <span className="analysis-audit-status">
                            {auditSummary.status === "ONLINE" ? "TCU conectado" : "Consulta local"}
                        </span>
                    )}
                </header>

                {loadingAudit ? (
                    <p className="analysis-empty-note">Consultando registros no Tribunal de Contas...</p>
                ) : auditProcesses.length === 0 && auditIrregular.length === 0 ? (
                    <p className="analysis-empty-note">
                        Nenhum processo ativo ou registro de conta julgada irregular vinculado a {lawmaker.name} na consulta ao Tribunal de Contas.
                    </p>
                ) : (
                    <div className="analysis-votes-list">
                        {auditProcesses.map((proc) => (
                            <article key={proc.id} className="analysis-vote-item">
                                <div className="analysis-vote-top">
                                    <h3 className="vote-item-title tabular-nums">{proc.processNumber}</h3>
                                    <span className="analysis-civic-tag">{proc.status}</span>
                                </div>
                                <p className="vote-item-desc">{proc.subject}</p>
                                <p className="analysis-audit-meta">
                                    Órgão: {proc.organ} — Relatoria: {proc.relator}
                                </p>
                            </article>
                        ))}
                        {auditIrregular.map((acc) => (
                            <article key={acc.id} className="analysis-vote-item">
                                <div className="analysis-vote-top">
                                    <h3 className="vote-item-title">{acc.responsibleName}</h3>
                                    {acc.deliberationNumber && (
                                        <span className="analysis-civic-tag tabular-nums">
                                            Acórdão {acc.deliberationNumber}
                                        </span>
                                    )}
                                </div>
                                <p className="vote-item-desc">{acc.roleOrTitle}</p>
                                {acc.processNumber && (
                                    <p className="analysis-audit-meta tabular-nums">
                                        Processo: {acc.processNumber}
                                    </p>
                                )}
                            </article>
                        ))}
                    </div>
                )}
            </section>

            <section className="analysis-ai-civic-banner" aria-label="Assistente Huari IA">
                <div className="ai-banner-content">
                    <h2>Análise assistida deste mandato</h2>
                    <p>
                        Consulte a assistente cívica para cruzar despesas da Cota Parlamentar e proposições de {lawmaker.name}.
                    </p>
                </div>

                <button type="button" className="btn-ask-ai" onClick={handleAskAi}>
                    Abrir no Chat Huari
                </button>
            </section>
        </div>
    );
}

ParliamentarianAnalysis.propTypes = {
    lawmaker: PropTypes.object,
};
