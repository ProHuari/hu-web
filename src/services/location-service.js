/**
 * Location & Regional Citizenship Service for Huari Civic Platform.
 * Connects to Spring Boot /localidades endpoints (IBGE States, Municipalities, and ViaCEP).
 */

import { apiClient } from './api';
import { UF_OPTIONS } from '../data/lawmakers';

const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== 'false';

const FALLBACK_STATES = UF_OPTIONS.filter((opt) => opt.value !== '').map((opt, idx) => ({
    id: idx + 1,
    sigla: opt.value,
    nome: opt.label.replace(/\s*\([A-Z]{2}\)\s*$/, ''),
    label: opt.label,
    value: opt.value,
}));

let cachedStates = null;
const cachedMunicipalities = new Map();

export const locationService = {
    async getStates() {
        if (cachedStates) {
            return cachedStates;
        }

        if (USE_MOCKS) {
            cachedStates = FALLBACK_STATES;
            return cachedStates;
        }

        try {
            const data = await apiClient('/localidades/estados');
            if (Array.isArray(data) && data.length > 0) {
                cachedStates = data.map((item) => ({
                    id: item.id,
                    sigla: item.sigla,
                    nome: item.nome,
                    regiao: item.regiao || null,
                    value: item.sigla,
                    label: `${item.nome} (${item.sigla})`,
                }));
                return cachedStates;
            }
        } catch {
            // Retorna lista local de estados em caso de indisponibilidade
        }

        return FALLBACK_STATES;
    },

    async getMunicipalities(uf) {
        const cleanUf = String(uf || '').trim().toUpperCase();
        if (cleanUf.length !== 2) {
            return [];
        }

        if (cachedMunicipalities.has(cleanUf)) {
            return cachedMunicipalities.get(cleanUf);
        }

        if (USE_MOCKS) {
            return [];
        }

        try {
            const data = await apiClient(`/localidades/estados/${encodeURIComponent(cleanUf)}/municipios`);
            const list = Array.isArray(data)
                ? data.map((m) => ({
                      id: m.id,
                      nome: m.nome,
                  }))
                : [];
            if (list.length > 0) {
                cachedMunicipalities.set(cleanUf, list);
            }
            return list;
        } catch {
            return [];
        }
    },

    async lookupCep(rawCep) {
        const cleanCep = String(rawCep || '').replace(/\D/g, '');
        if (cleanCep.length !== 8) {
            throw new Error('Informe um CEP válido com 8 dígitos.');
        }

        if (USE_MOCKS) {
            await new Promise((resolve) => setTimeout(resolve, 250));
            return {
                cep: cleanCep.replace(/^(\d{5})(\d{3})$/, '$1-$2'),
                logradouro: '',
                bairro: '',
                localidade: 'Brasília',
                uf: 'DF',
                estado: 'Distrito Federal',
                regiao: 'Centro-Oeste',
                erro: false,
            };
        }

        const data = await apiClient(`/localidades/cep/${encodeURIComponent(cleanCep)}`);
        if (!data || data.erro || data.uf === 'BR') {
            throw new Error('CEP não encontrado ou indisponível no momento.');
        }

        return {
            cep: data.cep || cleanCep,
            logradouro: data.logradouro || '',
            complemento: data.complemento || '',
            bairro: data.bairro || '',
            localidade: data.localidade || '',
            uf: String(data.uf || '').toUpperCase(),
            estado: data.estado || '',
            regiao: data.regiao || '',
            ibge: data.ibge || '',
            ddd: data.ddd || '',
            erro: Boolean(data.erro),
        };
    },
};
