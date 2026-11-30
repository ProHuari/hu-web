/**
 * Civic AI Assistant Service for Huari Platform.
 * Integrates with Spring Boot /ia/tutor, /ia/explicar-projeto-lei,
 * and /historico-ia (CRUD + Server-Sent Events streaming).
 */

import { apiClient, getAuthToken } from './api';

const API_BASE_URL = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== 'false';

const DEMO_KNOWLEDGE_RESPONSES = {
    expenses: `A **Cota para o Exercício da Atividade Parlamentar (CEAP)** é uma verba pública mensal destinada a deputados e senadores para cobrir despesas diretamente vinculadas ao trabalho legislativo.

Entre os gastos amparados pela cota estão a divulgação da atividade parlamentar, a emissão de passagens aéreas e hospedagem entre Brasília e o estado de origem, a locação de veículos e combustíveis e a contratação de consultorias técnicas de apoio ao mandato.`,

    pec: `Uma **Proposta de Emenda à Constituição (PEC)** modifica diretamente o texto constitucional de 1988 e exige aprovação por **três quintos dos votos** (308 deputados e 49 senadores) em dois turnos em cada Casa antes de ser promulgada pelas Mesas do Congresso.`,

    quotient: `Nas eleições proporcionais, o **Quociente Eleitoral (QE)** resulta da divisão dos votos válidos pelo número de cadeiras em disputa. Cada partido conquista vagas diretas conforme seu **Quociente Partidário (QP)** e participa da distribuição das sobras pela maior média.`,

    auditing: `Nos portais da **Câmara dos Deputados**, do **Senado Federal** e da **Plataforma Huari**, você acompanha notas fiscais da CEAP, projetos de lei e repasses federais com respaldo da **Lei de Acesso à Informação (Lei 12.527/2011)**.`,
};

function getDemoResponse(query) {
    const lowerQuery = String(query || '').toLowerCase();
    if (lowerQuery.includes('cota') || lowerQuery.includes('ceap') || lowerQuery.includes('despesa')) {
        return DEMO_KNOWLEDGE_RESPONSES.expenses;
    }
    if (lowerQuery.includes('pec') || lowerQuery.includes('emenda') || lowerQuery.includes('projeto') || lowerQuery.includes('lei')) {
        return DEMO_KNOWLEDGE_RESPONSES.pec;
    }
    if (lowerQuery.includes('quociente') || lowerQuery.includes('voto') || lowerQuery.includes('elei')) {
        return DEMO_KNOWLEDGE_RESPONSES.quotient;
    }
    if (lowerQuery.includes('fiscalizar') || lowerQuery.includes('lai') || lowerQuery.includes('auditar')) {
        return DEMO_KNOWLEDGE_RESPONSES.auditing;
    }
    return `Posso explicar regras da **Cota Parlamentar (CEAP)**, tramitação de **Projetos de Lei e PECs**, orçamento público ou caminhos práticos de fiscalização cidadã.`;
}

export const chatService = {
    async sendMessage(query, history = [], options = {}) {
        const { subject = 'Auditoria Cívica e Transparência', lessonContext } = options;

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 400));
            return {
                response: getDemoResponse(query),
                suggestedTopics: [],
            };
        }

        const hasToken = Boolean(getAuthToken());

        if (hasToken && !lessonContext) {
            try {
                const histData = await apiClient('/historico-ia', {
                    method: 'POST',
                    body: { question: query },
                });
                if (histData?.answer || histData?.response) {
                    return {
                        response: histData.answer || histData.response,
                        mode: histData.mode || 'LIVE',
                        id: histData.id,
                        queriedAt: histData.queriedAt || null,
                        suggestedTopics: [],
                    };
                }
            } catch {
                // Continua para /ia/tutor que possui RAG integrado e contingência automática
            }
        }

        const data = await apiClient('/ia/tutor', {
            method: 'POST',
            body: {
                question: query,
                subject,
                lessonContext: lessonContext || undefined,
                history: Array.isArray(history) ? history.slice(-6) : undefined,
            },
        });

        const answer = data?.answer || data?.response;
        if (!answer) {
            throw new Error('A assistente não retornou resposta no momento.');
        }

        return {
            response: answer,
            mode: data?.mode,
            id: data?.historyId || null,
            queriedAt: data?.answeredAt || null,
            suggestedTopics: Array.isArray(data?.suggestedTopics) ? data.suggestedTopics : [],
            disclaimer: data?.disclaimer,
        };
    },

    async streamMessage(question, { onChunk, onDone } = {}) {
        const token = getAuthToken();
        if (USE_MOCKS || !token) {
            const fallback = await this.sendMessage(question);
            onChunk?.(fallback.response);
            onDone?.(fallback);
            return fallback;
        }

        const url = `${API_BASE_URL.replace(/\/+$/, '')}/historico-ia/stream`;
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'text/event-stream',
                Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ question }),
        });

        if (!response.ok || !response.body) {
            const fallback = await this.sendMessage(question);
            onChunk?.(fallback.response);
            onDone?.(fallback);
            return fallback;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let fullText = '';
        let finalData = null;

        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split('\n\n');
            buffer = events.pop() || '';

            events.forEach((rawEvent) => {
                const lines = rawEvent.split('\n');
                let eventName = 'message';
                let dataPayload = '';
                lines.forEach((line) => {
                    if (line.startsWith('event:')) {
                        eventName = line.slice(6).trim();
                    } else if (line.startsWith('data:')) {
                        dataPayload += line.slice(5);
                    }
                });

                if (eventName === 'chunk') {
                    fullText += dataPayload;
                    onChunk?.(dataPayload, fullText);
                } else if (eventName === 'done') {
                    try {
                        finalData = JSON.parse(dataPayload);
                    } catch {
                        finalData = { answer: fullText };
                    }
                }
            });
        }

        const result = {
            response: finalData?.answer || fullText,
            id: finalData?.id || null,
            queriedAt: finalData?.queriedAt || null,
            mode: 'STREAM',
        };
        onDone?.(result);
        return result;
    },

    async explainBill({ billCode, ementa, summary, author, theme, title }) {
        const cleanCode = String(billCode || 'PL').trim();
        const cleanEmenta = String(ementa || summary || title || 'Proposição legislativa em tramitação.').trim();

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            return {
                billCode: cleanCode,
                originalEmenta: cleanEmenta,
                simplifiedExplanation: `Em linguagem direta: a proposição ${cleanCode} trata de ${cleanEmenta}`,
                practicalImpacts: 'Afeta a regulamentação e o acompanhamento público do tema proposto.',
                pointsInFavor: ['Amplia a transparência normativa sobre o tema.'],
                pointsAgainst: ['Exige regulamentação e acompanhamento de execução.'],
                mode: 'FALLBACK_SIMULATION',
            };
        }

        return apiClient('/ia/explicar-projeto-lei', {
            method: 'POST',
            body: {
                billCode: cleanCode,
                ementa: cleanEmenta,
                author: author || title || undefined,
                theme: theme || 'Legislativo Brasileiro',
            },
        });
    },

    async getHistory(page = 0, size = 20) {
        if (USE_MOCKS || !getAuthToken()) {
            return [];
        }
        const res = await apiClient('/historico-ia', {
            params: { page, size },
        });
        return res?.content ?? (Array.isArray(res) ? res : []);
    },

    async getHistoryById(id) {
        if (!id || USE_MOCKS || !getAuthToken()) {
            return null;
        }
        return apiClient(`/historico-ia/${encodeURIComponent(id)}`);
    },

    async deleteHistory(id) {
        if (!id || USE_MOCKS || !getAuthToken()) {
            return { success: true, id };
        }
        await apiClient(`/historico-ia/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        });
        return { success: true, id };
    },
};
