import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
    RiArrowRightLine,
    RiAddLine,
    RiFileEditLine,
    RiRefreshLine,
} from 'react-icons/ri';
import { adminAnalyticsService } from '../../../services/admin-analytics-service';
import { lawmakersService } from '../../../services/lawmakers-service';
import { useToast } from '../../../context/useToast';
import { SkeletonBlock } from '../../skeleton';
import './style.css';

function AdminDashboardSkeleton() {
    return (
        <div className="admin-dash-skeleton" aria-label="Carregando painel administrativo" role="status">
            <SkeletonBlock width="100%" height="140px" style={{ borderRadius: '16px' }} />
            <div className="admin-dash-kpis-grid">
                <SkeletonBlock width="100%" height="112px" style={{ borderRadius: '14px' }} />
                <SkeletonBlock width="100%" height="112px" style={{ borderRadius: '14px' }} />
                <SkeletonBlock width="100%" height="112px" style={{ borderRadius: '14px' }} />
                <SkeletonBlock width="100%" height="112px" style={{ borderRadius: '14px' }} />
            </div>
            <div className="admin-dash-analytics-row">
                <SkeletonBlock width="100%" height="300px" style={{ borderRadius: '16px' }} />
                <SkeletonBlock width="100%" height="300px" style={{ borderRadius: '16px' }} />
            </div>
        </div>
    );
}

export default function AdminDashboardView() {
    const toast = useToast();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [syncingCamara, setSyncingCamara] = useState(false);

    const loadMetrics = useCallback(() => {
        return adminAnalyticsService
            .getDashboardMetrics()
            .then((res) => {
                setData(res);
            })
            .catch((err) => {
                console.error('Falha ao carregar métricas de administração', err);
            });
    }, []);

    useEffect(() => {
        let isMounted = true;
        adminAnalyticsService
            .getDashboardMetrics()
            .then((res) => {
                if (isMounted) {
                    setData(res);
                }
            })
            .catch((err) => {
                console.error('Falha ao carregar métricas de administração', err);
            })
            .finally(() => {
                if (isMounted) setLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, []);

    const handleSyncCamara = async () => {
        setSyncingCamara(true);
        try {
            const res = await lawmakersService.syncCamaraDeputies({ limit: 50 });
            if (res?.status === 'SUCCESS') {
                toast?.success?.(
                    `Sincronização concluída: ${res.createdCount || 0} novos e ${res.updatedCount || 0} atualizados.`
                );
            } else {
                toast?.info?.(res?.message || 'Sincronização executada.');
            }
            await loadMetrics();
        } catch (err) {
            toast?.error?.(err?.message || 'Não foi possível sincronizar deputados agora.');
        } finally {
            setSyncingCamara(false);
        }
    };

    if (loading || !data) {
        return <AdminDashboardSkeleton />;
    }

    const { overview, aiMetrics, courseEngagement, integrations = [], systemHealth } = data;
    const maxDailyCount = Math.max(...aiMetrics.dailyPromptVolume.map((d) => d.count), 1);

    return (
        <motion.div
            className="admin-dash"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
            <header className="admin-dash-header">
                <div className="admin-dash-header-left">
                    <span className="admin-dash-kicker">Administração</span>
                    <h1 className="admin-dash-title">Painel da Plataforma</h1>
                    <p className="admin-dash-subtitle">
                        Indicadores de usuários, matrículas, consultas à IA, base legislativa e integrações externas.
                    </p>
                </div>

                <div className="admin-dash-header-actions">
                    <button
                        type="button"
                        className="admin-dash-action-btn admin-dash-action-btn--secondary"
                        onClick={handleSyncCamara}
                        disabled={syncingCamara}
                    >
                        <RiRefreshLine size={16} aria-hidden="true" />
                        <span>{syncingCamara ? 'Sincronizando Câmara...' : 'Sincronizar Câmara'}</span>
                    </button>
                    <Link
                        to="/admin/courses"
                        className="admin-dash-action-btn admin-dash-action-btn--secondary"
                    >
                        <RiFileEditLine size={16} aria-hidden="true" />
                        <span>Gerenciar trilhas</span>
                    </Link>
                    <Link
                        to="/admin/courses/new"
                        className="admin-dash-action-btn admin-dash-action-btn--primary"
                    >
                        <RiAddLine size={17} aria-hidden="true" />
                        <span>Nova trilha</span>
                    </Link>
                </div>
            </header>

            <section className="admin-dash-kpis-grid" aria-label="Indicadores gerais">
                <div className="admin-dash-kpi-card">
                    <span className="admin-dash-kpi-label">Usuários cadastrados</span>
                    <div className="admin-dash-kpi-value-row">
                        <span className="admin-dash-kpi-value tabular-nums">
                            {overview.totalUsers.toLocaleString('pt-BR')}
                        </span>
                    </div>
                    <p className="admin-dash-kpi-sub">Contas ativas</p>
                </div>

                <div className="admin-dash-kpi-card">
                    <span className="admin-dash-kpi-label">Matrículas em trilhas</span>
                    <div className="admin-dash-kpi-value-row">
                        <span className="admin-dash-kpi-value tabular-nums">
                            {overview.totalEnrollments.toLocaleString('pt-BR')}
                        </span>
                        <span className="admin-dash-kpi-meta tabular-nums">
                            {courseEngagement.completionRate} concluídas
                        </span>
                    </div>
                    <p className="admin-dash-kpi-sub">Academia Cívica</p>
                </div>

                <div className="admin-dash-kpi-card">
                    <span className="admin-dash-kpi-label">Consultas à IA</span>
                    <div className="admin-dash-kpi-value-row">
                        <span className="admin-dash-kpi-value tabular-nums">
                            {overview.totalAiPrompts.toLocaleString('pt-BR')}
                        </span>
                        <span className="admin-dash-kpi-meta">
                            {systemHealth.aiApiStatus === 'OPERATIONAL' ? 'Gemini ativo' : 'Contingência local'}
                        </span>
                    </div>
                    <p className="admin-dash-kpi-sub">Histórico persistido</p>
                </div>

                <div className="admin-dash-kpi-card">
                    <span className="admin-dash-kpi-label">Catálogo de trilhas</span>
                    <div className="admin-dash-kpi-value-row">
                        <span className="admin-dash-kpi-value tabular-nums">
                            {overview.publishedCoursesCount}
                        </span>
                        {overview.draftCoursesCount > 0 && (
                            <span className="admin-dash-kpi-meta">
                                {overview.draftCoursesCount} rascunho(s)
                            </span>
                        )}
                    </div>
                    <p className="admin-dash-kpi-sub">
                        {overview.totalLessonsCount} aulas publicadas
                    </p>
                </div>
            </section>

            <section className="admin-dash-analytics-row" aria-label="Uso da IA e base legislativa">
                <div className="admin-dash-card">
                    <div className="admin-dash-card-header">
                        <h2 className="admin-dash-card-title">Perguntas registradas nos últimos 7 dias</h2>
                        <span className="admin-dash-meta-note tabular-nums">
                            Total: {aiMetrics.totalPrompts}
                        </span>
                    </div>

                    <div className="admin-ai-chart-section">
                        <div className="admin-ai-chart-bars">
                            {aiMetrics.dailyPromptVolume.map((item) => {
                                const heightPercent =
                                    item.count > 0
                                        ? Math.max(8, Math.round((item.count / maxDailyCount) * 100))
                                        : 4;
                                return (
                                    <div key={item.isoDate || item.day} className="admin-ai-bar-col">
                                        <div
                                            className="admin-ai-bar-fill"
                                            style={{ height: `${heightPercent}%` }}
                                            title={`${item.day}: ${item.count} perguntas`}
                                        />
                                        <span className="admin-ai-bar-day">{item.day}</span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="admin-ai-metric-tiles">
                        <div className="admin-ai-tile">
                            <span className="admin-ai-tile-label">Parlamentares</span>
                            <span className="admin-ai-tile-value tabular-nums">
                                {overview.totalParliamentarians.toLocaleString('pt-BR')}
                            </span>
                            <span className="admin-ai-tile-hint">
                                {overview.deputiesCount} deputados e {overview.senatorsCount} senadores
                            </span>
                        </div>

                        <div className="admin-ai-tile">
                            <span className="admin-ai-tile-label">Projetos de Lei</span>
                            <span className="admin-ai-tile-value tabular-nums">
                                {overview.totalBillsCount.toLocaleString('pt-BR')}
                            </span>
                            <span className="admin-ai-tile-hint">Base para consultas RAG</span>
                        </div>

                        <div className="admin-ai-tile" style={{ gridColumn: 'span 2' }}>
                            <span className="admin-ai-tile-label">Despesas CEAP registradas</span>
                            <span className="admin-ai-tile-value tabular-nums">
                                {overview.totalExpensesFormatted}
                            </span>
                            <span className="admin-ai-tile-hint">Soma consolidada na base</span>
                        </div>
                    </div>
                </div>

                <div className="admin-dash-card">
                    <div className="admin-dash-card-header">
                        <h2 className="admin-dash-card-title">Últimas perguntas enviadas</h2>
                    </div>

                    {aiMetrics.recentTopics.length === 0 ? (
                        <p className="admin-empty-text">
                            Nenhuma pergunta registrada no histórico autenticado até o momento.
                        </p>
                    ) : (
                        <div className="admin-topics-list">
                            {aiMetrics.recentTopics.map((topic) => (
                                <div key={topic.id} className="admin-topic-item">
                                    <span className="admin-topic-title">{topic.topic}</span>
                                    {topic.createdAt && (
                                        <span className="admin-topic-count tabular-nums">
                                            {new Date(topic.createdAt).toLocaleDateString('pt-BR')}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </section>

            <section className="admin-dash-analytics-row" aria-label="Cursos e status de integrações">
                <div className="admin-dash-card">
                    <div className="admin-dash-card-header">
                        <h2 className="admin-dash-card-title">Trilhas no catálogo</h2>
                        <Link to="/admin/courses" className="admin-text-link">
                            <span>Gerenciar catálogo</span>
                            <RiArrowRightLine size={14} />
                        </Link>
                    </div>

                    {courseEngagement.topCourses.length === 0 ? (
                        <p className="admin-empty-text">Nenhum curso cadastrado no momento.</p>
                    ) : (
                        <div className="admin-courses-ranked-list">
                            {courseEngagement.topCourses.map((course) => (
                                <div key={course.id} className="admin-course-rank-item">
                                    <div className="admin-course-rank-details">
                                        <span className="admin-course-rank-title">{course.title}</span>
                                        <span className="admin-course-rank-stats tabular-nums">
                                            {course.category} — {course.lessonsCount} aulas, {course.enrolledStudents} matrículas
                                        </span>
                                    </div>

                                    <Link
                                        to={`/admin/courses/${course.id}/edit`}
                                        className="admin-mini-edit-btn"
                                        title={`Editar ${course.title}`}
                                    >
                                        <RiFileEditLine size={13} />
                                        <span>Editar</span>
                                    </Link>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="admin-dash-card">
                    <div className="admin-dash-card-header">
                        <h2 className="admin-dash-card-title">Status das integrações externas</h2>
                        {systemHealth.checkedAt && (
                            <span className="admin-dash-meta-note tabular-nums">
                                Verificado às {new Date(systemHealth.checkedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                        )}
                    </div>

                    {integrations.length === 0 ? (
                        <p className="admin-empty-text">
                            Não foi possível consultar o status das integrações externas agora.
                        </p>
                    ) : (
                        <div className="admin-integrations-list">
                            {integrations.map((item) => (
                                <div key={item.id || item.name} className="admin-integration-row">
                                    <div className="admin-integration-info">
                                        <span className="admin-integration-name">{item.name}</span>
                                        {item.details && (
                                            <p className="admin-integration-details">{item.details}</p>
                                        )}
                                    </div>
                                    <span
                                        className={`admin-status-tag ${
                                            item.status === 'ONLINE'
                                                ? 'admin-status-tag--online'
                                                : 'admin-status-tag--fallback'
                                        }`}
                                    >
                                        {item.status === 'ONLINE' ? 'Online' : 'Contingência'}
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}

                    {overview.draftCoursesCount > 0 && (
                        <div className="admin-draft-alert-banner">
                            <div className="admin-draft-alert-text">
                                <strong className="admin-draft-alert-title">
                                    {overview.draftCoursesCount} trilha(s) em rascunho
                                </strong>
                                <p className="admin-draft-alert-desc">
                                    Revise antes de publicar no catálogo público.
                                </p>
                            </div>
                            <Link
                                to="/admin/courses"
                                className="admin-mini-edit-btn"
                            >
                                Revisar
                            </Link>
                        </div>
                    )}
                </div>
            </section>
        </motion.div>
    );
}
