/**
 * Lawmakers Service for Huari Civic Platform.
 * Connects to Spring Boot /transparencia endpoints with server-side search/filters,
 * pagination (Spring Pageable), real CEAP expenses, legislative bills, and metrics.
 */

import { apiClient } from './api';
import { MOCK_LAWMAKERS, CONGRESSIONAL_STATS } from '../data/lawmakers';

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== 'false';
export const DEFAULT_LAWMAKER_AVATAR = '/images/default-avatar.png';

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
});

const compactCurrencyFormatter = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
});

function resolveOfficialPhotoUrl(item) {
    const explicit = item?.avatar || item?.photoUrl || item?.urlFoto;
    if (typeof explicit === 'string' && explicit.trim() !== '') {
        return explicit.trim();
    }
    if (!item?.externalId) {
        return null;
    }
    const externalId = encodeURIComponent(String(item.externalId).trim());
    if (item.chamber === 'FEDERAL_SENATE') {
        return `https://www.senado.leg.br/senadores/img/fotos-oficiais/senador${externalId}.jpg`;
    }
    return `https://www.camara.leg.br/internet/deputado/bandep/${externalId}.jpg`;
}

export function normalizeLawmaker(item) {
    if (!item) return null;
    const isSenator = item.chamber === 'FEDERAL_SENATE';
    const roleLabel = isSenator ? 'Senador' : 'Deputado Federal';
    const chamberLabel = isSenator ? 'Senado Federal' : 'Câmara dos Deputados';
    const avatar = resolveOfficialPhotoUrl(item) || DEFAULT_LAWMAKER_AVATAR;

    const billsCount = Number(item.billsCount ?? item.projectsNum ?? (parseInt(item.projects, 10) || 0));
    const expensesCount = Number(item.expensesCount ?? 0);
    const totalExpensesNum = Number(item.totalExpenses ?? item.expensesNum ?? 0);

    return {
        ...item,
        id: item.id,
        name: item.name,
        party: item.party,
        state: item.state,
        chamber: item.chamber,
        chamberLabel,
        role: item.role || roleLabel,
        position: item.position || roleLabel,
        avatar,
        attendance: item.attendance || null,
        attendanceNum: typeof item.attendanceNum === 'number' ? item.attendanceNum : null,
        billsCount,
        projects: String(billsCount),
        projectsNum: billsCount,
        expensesCount,
        expenses: totalExpensesNum > 0
            ? compactCurrencyFormatter.format(totalExpensesNum)
            : (item.expenses || 'Sem registros'),
        expensesNum: totalExpensesNum,
        totalExpensesFormatted: currencyFormatter.format(totalExpensesNum),
    };
}

function mapSortToBackend(sortKey) {
    switch (sortKey) {
        case 'name_desc':
            return 'name,desc';
        case 'party_asc':
            return 'party,asc';
        case 'state_asc':
            return 'state,asc';
        case 'name_asc':
        default:
            return 'name,asc';
    }
}

function sortClientItems(items, sortKey) {
    const list = [...items];
    list.sort((a, b) => {
        if (sortKey === 'name_desc') return (b.name || '').localeCompare(a.name || '');
        if (sortKey === 'bills_desc') return (b.billsCount || 0) - (a.billsCount || 0);
        if (sortKey === 'expenses_asc') return (a.expensesNum || 0) - (b.expensesNum || 0);
        if (sortKey === 'expenses_desc') return (b.expensesNum || 0) - (a.expensesNum || 0);
        return (a.name || '').localeCompare(b.name || '');
    });
    return list;
}

function filterAndPaginateMock(filters = {}, pagination = { page: 1, limit: 6 }) {
    const { search = '', state = '', party = '', chamber = '', sort = 'name_asc' } = filters;
    const { page = 1, limit = 6 } = pagination;

    const filtered = MOCK_LAWMAKERS.filter((item) => {
        const matchesSearch = search
            ? item.name.toLowerCase().includes(search.toLowerCase()) ||
              item.party.toLowerCase().includes(search.toLowerCase())
            : true;
        const matchesState = state ? item.state === state : true;
        const matchesParty = party ? item.party === party : true;
        const matchesChamber = chamber ? item.chamber === chamber : true;
        return matchesSearch && matchesState && matchesParty && matchesChamber;
    });

    const sorted = sortClientItems(filtered.map(normalizeLawmaker), sort);
    const totalElements = sorted.length;
    const startIndex = (page - 1) * limit;
    const items = sorted.slice(startIndex, startIndex + limit);

    return {
        items,
        totalElements,
        totalPages: Math.ceil(totalElements / limit) || 1,
        currentPage: page,
    };
}

function normalizeCamaraExpense(exp, idx = 0) {
    const amount = Number(exp?.valorLiquido ?? exp?.valorDocumento ?? exp?.amount ?? 0);
    const rawDate =
        exp?.dataDocumento ||
        exp?.expenseDate ||
        (exp?.ano && exp?.mes ? `${exp.ano}-${String(exp.mes).padStart(2, '0')}-01` : '');
    return {
        id: exp?.id || exp?.codDocumento || `cam-exp-${idx + 1}`,
        expenseCategory: exp?.expenseCategory || exp?.tipoDespesa || 'Despesa parlamentar',
        supplierName: exp?.supplierName || exp?.nomeFornecedor || 'Fornecedor não informado',
        amount,
        expenseDate: String(rawDate).slice(0, 10),
        documentUrl: exp?.documentUrl || exp?.urlDocumento || null,
    };
}

function groupExpensesByYearAndCategory(rawExpenses = []) {
    if (!Array.isArray(rawExpenses) || rawExpenses.length === 0) {
        return { expensesByYear: {}, formattedRows: [], grandTotal: 0 };
    }

    const groupedByYear = {};
    const formattedRows = [];
    let grandTotal = 0;

    rawExpenses.forEach((exp) => {
        const numericAmount = Number(exp.amount || 0);
        grandTotal += numericAmount;
        const rawDate = exp.expenseDate || '';
        const yearMatch = String(rawDate).match(/^(\d{4})/);
        const yearKey = yearMatch ? `Cota ${yearMatch[1]}` : 'Registros CEAP';
        const category = exp.expenseCategory || 'Outras despesas parlamentares';

        if (!groupedByYear[yearKey]) {
            groupedByYear[yearKey] = { total: 0, byCategory: {} };
        }
        groupedByYear[yearKey].total += numericAmount;
        groupedByYear[yearKey].byCategory[category] =
            (groupedByYear[yearKey].byCategory[category] || 0) + numericAmount;

        formattedRows.push({
            id: exp.id,
            date: rawDate,
            yearKey,
            category,
            supplier: exp.supplierName || 'Fornecedor não informado',
            amountNum: numericAmount,
            amountFormatted: currencyFormatter.format(numericAmount),
            documentUrl: exp.documentUrl || null,
        });
    });

    const expensesByYear = {};
    Object.keys(groupedByYear)
        .sort((a, b) => b.localeCompare(a))
        .forEach((yearKey) => {
            const yearBucket = groupedByYear[yearKey];
            const yearTotal = yearBucket.total || 1;

            expensesByYear[yearKey] = Object.entries(yearBucket.byCategory)
                .map(([category, sumAmount]) => {
                    const percentage = Math.min(100, Math.max(1, Math.round((sumAmount / yearTotal) * 100)));
                    const tone = percentage >= 35 ? 'high' : percentage >= 18 ? 'medium' : 'low';
                    return {
                        title: category,
                        category,
                        amountNum: sumAmount,
                        amount: currencyFormatter.format(sumAmount),
                        percentage,
                        tone,
                    };
                })
                .sort((a, b) => b.amountNum - a.amountNum);
        });

    const grandDenominator = grandTotal || 1;
    const enrichedRows = formattedRows.map((row) => ({
        ...row,
        percentage: Number(((row.amountNum / grandDenominator) * 100).toFixed(1)),
    }));

    return { expensesByYear, formattedRows: enrichedRows, grandTotal };
}

export const lawmakersService = {
    async getLawmakers(filters = {}, pagination = { page: 1, limit: 6 }) {
        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 200));
            return filterAndPaginateMock(filters, pagination);
        }

        const { search = '', state = '', party = '', chamber = '', sort = 'name_asc' } = filters;
        const pageNumber = Math.max(0, (pagination.page || 1) - 1);
        const pageSize = pagination.limit || 6;

        const res = await apiClient('/transparencia/parlamentares', {
            params: {
                page: pageNumber,
                size: pageSize,
                sort: mapSortToBackend(sort),
                search: search.trim() || undefined,
                state: state.trim() || undefined,
                party: party.trim() || undefined,
                chamber: chamber || undefined,
            },
        });

        const rawItems = res?.content ?? (Array.isArray(res) ? res : []);
        let normalizedItems = rawItems.map(normalizeLawmaker);

        if (sort === 'bills_desc' || sort === 'expenses_asc' || sort === 'expenses_desc') {
            normalizedItems = sortClientItems(normalizedItems, sort);
        }

        return {
            items: normalizedItems,
            totalElements: res?.page?.totalElements ?? res?.totalElements ?? normalizedItems.length,
            totalPages: res?.page?.totalPages ?? res?.totalPages ?? 1,
            currentPage: pagination.page || 1,
        };
    },

    async getLawmakerById(id) {
        if (!id) return null;

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 200));
            const numId = Number(id);
            const found = MOCK_LAWMAKERS.find((l) => l.id === numId);
            return found ? normalizeLawmaker(found) : null;
        }

        const [lawmakerRes, expensesRes, billsRes] = await Promise.allSettled([
            apiClient(`/transparencia/parlamentares/${encodeURIComponent(id)}`),
            apiClient('/transparencia/despesas', {
                params: { parliamentarianId: id, size: 200 },
            }),
            apiClient('/transparencia/projetos-lei', {
                params: { authorId: id, size: 50 },
            }),
        ]);

        if (lawmakerRes.status === 'rejected') {
            if (lawmakerRes.reason?.status === 404) return null;
            throw lawmakerRes.reason;
        }

        const data = lawmakerRes.value;
        if (!data) return null;

        let rawExpenses =
            expensesRes.status === 'fulfilled'
                ? expensesRes.value?.content ?? (Array.isArray(expensesRes.value) ? expensesRes.value : [])
                : [];

        if (
            rawExpenses.length === 0 &&
            data.externalId &&
            data.chamber !== 'FEDERAL_SENATE'
        ) {
            try {
                const liveCamaraExpenses = await apiClient(
                    `/transparencia/camara/deputados/${encodeURIComponent(data.externalId)}/despesas`
                );
                if (Array.isArray(liveCamaraExpenses) && liveCamaraExpenses.length > 0) {
                    rawExpenses = liveCamaraExpenses.map(normalizeCamaraExpense);
                }
            } catch {
                // Mantém lista local caso a consulta em tempo real não retorne registros
            }
        }

        const rawBills =
            billsRes.status === 'fulfilled'
                ? billsRes.value?.content ?? (Array.isArray(billsRes.value) ? billsRes.value : [])
                : [];

        const { expensesByYear, formattedRows, grandTotal } = groupExpensesByYearAndCategory(rawExpenses);
        const totalExpenses = grandTotal > 0 ? grandTotal : Number(data.totalExpenses || 0);
        const billsCount = rawBills.length > 0 ? rawBills.length : Number(data.billsCount || 0);
        const expensesCount = rawExpenses.length > 0 ? rawExpenses.length : Number(data.expensesCount || 0);

        return normalizeLawmaker({
            ...data,
            totalExpenses,
            expensesCount,
            billsCount,
            expensesByYear,
            quotaExpenses: expensesByYear,
            expenseRecords: formattedRows,
            bills: rawBills,
            totalExpensesFormatted: currencyFormatter.format(totalExpenses),
        });
    },

    async getCongressionalStats() {
        if (USE_MOCKS) {
            return CONGRESSIONAL_STATS;
        }

        const data = await apiClient('/transparencia/resumo');
        const deputiesCount = Number(data?.deputiesCount || 0);
        const senatorsCount = Number(data?.senatorsCount || 0);
        const totalParliamentarians = Number(data?.totalParliamentarians ?? deputiesCount + senatorsCount);
        const totalExpensesAmount = Number(data?.totalExpensesAmount || 0);
        const totalExpensesCount = Number(data?.totalExpensesCount || 0);
        const totalBillsCount = Number(data?.totalBillsCount || 0);

        return {
            totalParliamentarians,
            deputiesCount,
            senatorsCount,
            totalExpensesAmount,
            totalExpensesFormatted: currencyFormatter.format(totalExpensesAmount),
            totalExpensesCount,
            totalBillsCount,
        };
    },

    async createLawmaker(payload) {
        const res = await apiClient('/transparencia/parlamentares', {
            method: 'POST',
            body: payload,
        });
        return normalizeLawmaker(res);
    },

    async updateLawmaker(id, payload) {
        const res = await apiClient(`/transparencia/parlamentares/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: payload,
        });
        return normalizeLawmaker(res);
    },

    async deleteLawmaker(id) {
        await apiClient(`/transparencia/parlamentares/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
        return { success: true, id };
    },

    async getBills({ q = '', authorId, page = 0, size = 20 } = {}) {
        if (USE_MOCKS) {
            return { items: [], totalElements: 0, totalPages: 1 };
        }
        const res = await apiClient('/transparencia/projetos-lei', {
            params: {
                q: String(q || '').trim() || undefined,
                authorId: authorId || undefined,
                page,
                size,
            },
        });
        const items = res?.content ?? (Array.isArray(res) ? res : []);
        return {
            items: items.map((b) => ({
                ...b,
                source: 'LOCAL',
            })),
            totalElements: res?.page?.totalElements ?? res?.totalElements ?? items.length,
            totalPages: res?.page?.totalPages ?? res?.totalPages ?? 1,
        };
    },

    async getBillById(id) {
        if (!id || USE_MOCKS) return null;
        return apiClient(`/transparencia/projetos-lei/${encodeURIComponent(id)}`);
    },

    async createBill(payload) {
        return apiClient('/transparencia/projetos-lei', {
            method: 'POST',
            body: payload,
        });
    },

    async updateBill(id, payload) {
        return apiClient(`/transparencia/projetos-lei/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: payload,
        });
    },

    async deleteBill(id) {
        await apiClient(`/transparencia/projetos-lei/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
        return { success: true, id };
    },

    async getExpenses({ parliamentarianId, page = 0, size = 50 } = {}) {
        if (USE_MOCKS) return [];
        const res = await apiClient('/transparencia/despesas', {
            params: {
                parliamentarianId: parliamentarianId || undefined,
                page,
                size,
            },
        });
        return res?.content ?? (Array.isArray(res) ? res : []);
    },

    async createExpense(payload) {
        return apiClient('/transparencia/despesas', {
            method: 'POST',
            body: payload,
        });
    },

    async updateExpense(id, payload) {
        return apiClient(`/transparencia/despesas/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: payload,
        });
    },

    async deleteExpense(id) {
        await apiClient(`/transparencia/despesas/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
        return { success: true, id };
    },

    async getCamaraDeputies({ nome = '', uf = '', partido = '' } = {}) {
        if (USE_MOCKS) return [];
        const data = await apiClient('/transparencia/camara/deputados', {
            params: {
                nome: String(nome || '').trim() || undefined,
                uf: String(uf || '').trim() || undefined,
                partido: String(partido || '').trim() || undefined,
            },
        });
        const list = Array.isArray(data) ? data : [];
        return list.map((item) =>
            normalizeLawmaker({
                id: item.id,
                externalId: String(item.id || ''),
                name: item.nome,
                party: item.siglaPartido || 'S/PARTIDO',
                state: item.siglaUf || 'BR',
                chamber: 'CHAMBER_OF_DEPUTIES',
                urlFoto: item.urlFoto,
                email: item.email || '',
                source: 'CAMARA_LIVE',
            })
        );
    },

    async getCamaraDeputyExpenses(deputyExternalId, { ano, mes } = {}) {
        if (!deputyExternalId || USE_MOCKS) return { expensesByYear: {}, formattedRows: [], grandTotal: 0 };
        const data = await apiClient(
            `/transparencia/camara/deputados/${encodeURIComponent(deputyExternalId)}/despesas`,
            {
                params: {
                    ano: ano || undefined,
                    mes: mes || undefined,
                },
            }
        );
        const normalized = Array.isArray(data) ? data.map(normalizeCamaraExpense) : [];
        return groupExpensesByYearAndCategory(normalized);
    },

    async getCamaraPropositions({ siglaTipo = 'PL', ano, ementa = '' } = {}) {
        if (USE_MOCKS) return [];
        const data = await apiClient('/transparencia/camara/proposicoes', {
            params: {
                siglaTipo: String(siglaTipo || 'PL').trim() || 'PL',
                ano: ano || undefined,
                ementa: String(ementa || '').trim() || undefined,
            },
        });
        const list = Array.isArray(data) ? data : [];
        return list.map((item, idx) => {
            const code = `${item.siglaTipo || 'PL'} ${item.numero || ''}/${item.ano || ''}`.trim();
            return {
                id: item.id || `cam-prop-${idx + 1}`,
                code,
                title: code,
                summary: item.ementa || 'Ementa não informada.',
                status: 'Câmara dos Deputados',
                year: item.ano || null,
                uri: item.uri || null,
                source: 'CAMARA',
            };
        });
    },

    async syncCamaraDeputies({ uf = '', limit = 50 } = {}) {
        if (USE_MOCKS) {
            return {
                status: 'SUCCESS',
                message: 'Sincronização simulada concluída.',
                totalFound: 0,
                createdCount: 0,
                updatedCount: 0,
            };
        }
        return apiClient('/transparencia/camara/sincronizar', {
            method: 'POST',
            params: {
                uf: String(uf || '').trim() || undefined,
                limit: limit || 50,
            },
        });
    },

    async getSenadoSenators({ uf = '', partido = '' } = {}) {
        if (USE_MOCKS) return [];
        const data = await apiClient('/transparencia/senado/senadores', {
            params: {
                uf: String(uf || '').trim() || undefined,
                partido: String(partido || '').trim() || undefined,
            },
        });
        const list = Array.isArray(data) ? data : [];
        return list.map((item) =>
            normalizeLawmaker({
                id: item.codigo,
                externalId: String(item.codigo || ''),
                name: item.nomeParlamentar || item.nomeCompleto,
                party: item.siglaPartido || 'S/PARTIDO',
                state: item.siglaUf || 'BR',
                chamber: 'FEDERAL_SENATE',
                urlFoto: item.urlFoto,
                email: item.email || '',
                participacao: item.participacao || '',
                source: 'SENADO_LIVE',
            })
        );
    },

    async getSenadoMatters({ sigla = 'PL', ano } = {}) {
        if (USE_MOCKS) return [];
        const data = await apiClient('/transparencia/senado/materias', {
            params: {
                sigla: String(sigla || 'PL').trim() || 'PL',
                ano: ano || undefined,
            },
        });
        const list = Array.isArray(data) ? data : [];
        return list.map((item, idx) => {
            const code = `${item.sigla || 'PL'} ${item.numero || ''}/${item.ano || ''}`.trim();
            return {
                id: item.codigo || `sen-mat-${idx + 1}`,
                code,
                title: item.autor ? `Autoria: ${item.autor}` : code,
                summary: item.ementa || 'Ementa não informada.',
                authorName: item.autor || null,
                status: 'Senado Federal',
                year: item.ano || null,
                urlDetalhes: item.urlDetalhes || null,
                source: 'SENADO',
            };
        });
    },
};
