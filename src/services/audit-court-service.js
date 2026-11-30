/**
 * Audit Court Service (Tribunal de Contas — TCU / TCE) for Huari Civic Platform.
 * Connects to Spring Boot /transparencia/tribunal-contas endpoints for consolidated
 * oversight summaries, audit processes, and irregular accounts records.
 */

import { apiClient } from './api';

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== 'false';

export function normalizeAuditProcess(item, idx = 0) {
    if (!item) return null;
    return {
        id: item.id || item.numeroProcesso || item.processNumber || `proc-${idx + 1}`,
        processNumber: item.numeroProcesso || item.processNumber || 'Processo s/n',
        relator: item.relator || 'Relatoria não informada',
        status: item.situacao || item.status || 'Em tramitação',
        subject: item.assunto || item.subject || 'Fiscalização e conformidade pública',
        organ: item.orgao || item.organ || 'Órgão federal',
        decisionYear: item.ano ?? item.decisionYear ?? null,
    };
}

export function normalizeIrregularAccount(item, idx = 0) {
    if (!item) return null;
    return {
        id: item.id || item.processo || item.processNumber || `irr-${idx + 1}`,
        responsibleName: item.nome || item.responsibleName || 'Responsável não informado',
        documentNumber: item.cpfCnpj || item.documentNumber || '',
        roleOrTitle: item.cargo || item.roleOrTitle || 'Gestão pública',
        processNumber: item.processo || item.processNumber || '',
        deliberationDate: item.dataJulgamento || item.deliberationDate || '',
        deliberationNumber: item.acordao || item.deliberationNumber || '',
    };
}

export const auditCourtService = {
    async getSummary(query = '') {
        const cleanQuery = String(query || '').trim();

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 220));
            return {
                provider: 'Tribunal de Contas da União (TCU) / TCE',
                status: 'ONLINE',
                message: 'Dados obtidos do Tribunal de Contas.',
                totalItems: 0,
                queriedAt: new Date().toISOString(),
                processes: [],
                irregularAccounts: [],
                sourceUrl: 'https://dadosabertos.tcu.gov.br/api',
            };
        }

        const data = await apiClient('/transparencia/tribunal-contas/resumo', {
            params: {
                q: cleanQuery || undefined,
            },
        });

        const processes = Array.isArray(data?.processes)
            ? data.processes.map(normalizeAuditProcess).filter(Boolean)
            : [];
        const irregularAccounts = Array.isArray(data?.irregularAccounts)
            ? data.irregularAccounts.map(normalizeIrregularAccount).filter(Boolean)
            : [];

        return {
            provider: data?.provider || 'Tribunal de Contas da União (TCU) / TCE',
            status: data?.status || 'ONLINE',
            message: data?.message || '',
            totalItems: Number(data?.totalItems ?? processes.length + irregularAccounts.length),
            queriedAt: data?.queriedAt || null,
            processes,
            irregularAccounts,
            sourceUrl: data?.sourceUrl || 'https://dadosabertos.tcu.gov.br/api',
        };
    },

    async getProcesses({ subject = '', limit = 20 } = {}) {
        const cleanSubject = String(subject || '').trim();

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return [];
        }

        const data = await apiClient('/transparencia/tribunal-contas/processos', {
            params: {
                subject: cleanSubject || undefined,
                limit: limit || 20,
            },
        });

        const list = Array.isArray(data) ? data : data?.content ?? [];
        return list.map(normalizeAuditProcess).filter(Boolean);
    },

    async getIrregularAccounts({ name = '' } = {}) {
        const cleanName = String(name || '').trim();

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return [];
        }

        const data = await apiClient('/transparencia/tribunal-contas/contas-irregulares', {
            params: {
                name: cleanName || undefined,
            },
        });

        const list = Array.isArray(data) ? data : data?.content ?? [];
        return list.map(normalizeIrregularAccount).filter(Boolean);
    },
};
