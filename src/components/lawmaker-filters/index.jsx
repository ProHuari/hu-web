import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import {
    RiMapPinLine,
    RiFlagLine,
    RiGovernmentLine,
    RiSortDesc,
    RiFilterOffLine,
} from 'react-icons/ri';
import SearchInput from '../search-input';
import SelectFilter from '../select-filter';
import {
    UF_OPTIONS,
    PARTY_OPTIONS,
    CHAMBER_OPTIONS,
    SORT_OPTIONS,
} from '../../data/lawmakers';
import { locationService } from '../../services/location-service';
import './style.css';

export default function LawmakerFilters({
    filters = { search: '', chamber: '', state: '', party: '', sort: 'name_asc' },
    onFilterChange,
    onResetFilters,
    totalResults,
    className = '',
}) {
    const [stateOptions, setStateOptions] = useState(() =>
        UF_OPTIONS.map((opt) =>
            opt.value === '' ? { value: '', label: 'Todos os estados' } : opt
        )
    );
    const [cepInput, setCepInput] = useState('');
    const [cepLoading, setCepLoading] = useState(false);
    const [cepLocationLabel, setCepLocationLabel] = useState('');
    const [cepError, setCepError] = useState('');

    useEffect(() => {
        let isMounted = true;
        locationService
            .getStates()
            .then((states) => {
                if (isMounted && Array.isArray(states) && states.length > 0) {
                    setStateOptions([
                        { value: '', label: 'Todos os estados' },
                        ...states.map((s) => ({
                            value: s.sigla || s.value,
                            label: s.label || `${s.nome} (${s.sigla})`,
                        })),
                    ]);
                }
            })
            .catch(() => {});
        return () => {
            isMounted = false;
        };
    }, []);

    const handleCepLookup = async (rawVal) => {
        const digits = String(rawVal || '').replace(/\D/g, '');
        if (digits.length !== 8) return;

        setCepLoading(true);
        setCepError('');
        try {
            const res = await locationService.lookupCep(digits);
            if (res?.uf) {
                onFilterChange('state', res.uf);
                setCepLocationLabel(
                    res.localidade ? `${res.localidade}, ${res.uf}` : res.uf
                );
            }
        } catch (err) {
            setCepLocationLabel('');
            setCepError(err?.message || 'CEP não localizado.');
        } finally {
            setCepLoading(false);
        }
    };

    const handleCepChange = (e) => {
        const raw = e.target.value;
        const digits = raw.replace(/\D/g, '').slice(0, 8);
        const formatted =
            digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
        setCepInput(formatted);
        setCepError('');
        if (digits.length === 0) {
            setCepLocationLabel('');
        } else if (digits.length === 8) {
            handleCepLookup(digits);
        }
    };

    const handleResetAll = () => {
        setCepInput('');
        setCepLocationLabel('');
        setCepError('');
        onResetFilters();
    };

    const hasActiveFilters = Boolean(
        filters.search ||
            filters.chamber ||
            filters.state ||
            filters.party ||
            filters.sort !== 'name_asc' ||
            cepInput
    );

    return (
        <section
            className={`huari-lawmaker-filters-wrapper ${className}`}
            aria-label="Filtros e ordenação de parlamentares"
        >
            <div className="filters-top-row">
                <div className="search-container">
                    <SearchInput
                        value={filters.search}
                        onChange={(val) => onFilterChange('search', val)}
                        placeholder="Buscar por nome, partido ou UF..."
                    />
                </div>

                <div className="dropdowns-group">
                    <SelectFilter
                        label="Casa"
                        icon={RiGovernmentLine}
                        options={CHAMBER_OPTIONS}
                        value={filters.chamber || ''}
                        onChange={(val) => onFilterChange('chamber', val)}
                        placeholder="Câmara e Senado"
                    />

                    <SelectFilter
                        label="Estado"
                        icon={RiMapPinLine}
                        options={stateOptions}
                        value={filters.state}
                        onChange={(val) => {
                            if (!val) setCepLocationLabel('');
                            onFilterChange('state', val);
                        }}
                        placeholder="Todos os estados"
                    />

                    <SelectFilter
                        label="Partido"
                        icon={RiFlagLine}
                        options={PARTY_OPTIONS}
                        value={filters.party}
                        onChange={(val) => onFilterChange('party', val)}
                        placeholder="Todos os partidos"
                    />

                    <SelectFilter
                        label="Ordenar"
                        icon={RiSortDesc}
                        options={SORT_OPTIONS}
                        value={filters.sort}
                        onChange={(val) => onFilterChange('sort', val)}
                        placeholder="Nome (A – Z)"
                    />
                </div>
            </div>

            <div className="filters-bottom-row">
                <div className="filters-bottom-left">
                    {totalResults !== undefined && (
                        <span className="results-count tabular-nums">
                            <strong>{totalResults}</strong>{' '}
                            {totalResults === 1 ? 'parlamentar encontrado' : 'parlamentares encontrados'}
                        </span>
                    )}

                    <div className="cep-filter-inline">
                        <label htmlFor="lawmaker-cep-input" className="cep-filter-label">
                            Bancada por CEP:
                        </label>
                        <input
                            id="lawmaker-cep-input"
                            type="text"
                            inputMode="numeric"
                            className="cep-filter-input tabular-nums"
                            placeholder="00000-000"
                            value={cepInput}
                            onChange={handleCepChange}
                            aria-label="Filtrar bancada estadual por CEP"
                        />
                        {cepLoading && (
                            <span className="cep-filter-status">Consultando...</span>
                        )}
                        {!cepLoading && cepLocationLabel && (
                            <span className="cep-filter-resolved">{cepLocationLabel}</span>
                        )}
                        {!cepLoading && cepError && (
                            <span className="cep-filter-error" role="status">{cepError}</span>
                        )}
                    </div>
                </div>

                {hasActiveFilters && (
                    <button
                        type="button"
                        className="btn-clear-filters"
                        onClick={handleResetAll}
                        aria-label="Limpar todos os filtros ativos"
                    >
                        <RiFilterOffLine size={15} />
                        <span>Limpar filtros</span>
                    </button>
                )}
            </div>
        </section>
    );
}

LawmakerFilters.propTypes = {
    filters: PropTypes.shape({
        search: PropTypes.string,
        chamber: PropTypes.string,
        state: PropTypes.string,
        party: PropTypes.string,
        sort: PropTypes.string,
    }),
    onFilterChange: PropTypes.func.isRequired,
    onResetFilters: PropTypes.func.isRequired,
    totalResults: PropTypes.number,
    className: PropTypes.string,
};
