import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, X } from 'lucide-react';

export interface AutocompleteOption {
  value: string;
  sublabel?: string;
  badge?: string;
  prioritario?: boolean;
  meta?: string;
}

export interface AutocompleteComboboxProps {
  id?: string;
  value: string;
  onChange: (value: string, option?: AutocompleteOption) => void;
  options: AutocompleteOption[];
  placeholder?: string;
  required?: boolean;
  ariaLabel?: string;
  emptyMessage?: string;
  allowCustomValue?: boolean;
  className?: string;
}

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function renderTextoDestacado(texto: string, termo: string): React.ReactNode {
  const qNorm = normalizarBusca(termo);
  if (!qNorm) return texto;
  const textoNorm = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const idx = textoNorm.indexOf(qNorm);
  if (idx < 0) return texto;

  // Mapeia posições do texto sem acentos para o texto original (1:1 em caracteres base)
  const fim = idx + qNorm.length;
  return (
    <>
      {texto.slice(0, idx)}
      <mark className="bg-blue-100 text-blue-950 font-semibold rounded px-0.5">
        {texto.slice(idx, fim)}
      </mark>
      {texto.slice(fim)}
    </>
  );
}

export function AutocompleteCombobox({
  id,
  value,
  onChange,
  options,
  placeholder,
  required,
  ariaLabel,
  emptyMessage = 'Nenhuma opção encontrada.',
  allowCustomValue = true,
  className = '',
}: AutocompleteComboboxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const [aberto, setAberto] = useState(false);
  const [ativoIdx, setAtivoIdx] = useState(0);

  const opcoesFiltradas = useMemo(() => {
    const q = normalizarBusca(value);
    const list = options.filter((opt) => {
      if (!q) return true;
      const valNorm = normalizarBusca(opt.value);
      const subNorm = opt.sublabel ? normalizarBusca(opt.sublabel) : '';
      return valNorm.includes(q) || subNorm.includes(q);
    });

    return [...list].sort((a, b) => {
      // 1) Se há busca, correspondência exata / prefixo tem prioridade máxima
      if (q) {
        const aNorm = normalizarBusca(a.value);
        const bNorm = normalizarBusca(b.value);
        const aExact = aNorm === q ? 0 : aNorm.startsWith(q) ? 1 : 2;
        const bExact = bNorm === q ? 0 : bNorm.startsWith(q) ? 1 : 2;
        if (aExact !== bExact) return aExact - bExact;
      }
      // 2) Opções prioritárias (ex.: setores da secretaria selecionada)
      const aPri = a.prioritario ? 0 : 1;
      const bPri = b.prioritario ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      // 3) Ordem alfabética em português
      return a.value.localeCompare(b.value, 'pt-BR');
    });
  }, [options, value]);

  const existeMatchExato = useMemo(() => {
    const q = normalizarBusca(value);
    if (!q) return true;
    return options.some((opt) => normalizarBusca(opt.value) === q);
  }, [options, value]);

  const mostrarOpcaoNovoValor = Boolean(allowCustomValue && value.trim() && !existeMatchExato);

  useEffect(() => {
    setAtivoIdx(0);
  }, [value, aberto]);

  // Fecha ao clicar fora
  useEffect(() => {
    if (!aberto) return;
    function handleOutside(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAberto(false);
      }
    }
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [aberto]);

  // Garante que o item destacado fique visível ao navegar pelas setas
  useEffect(() => {
    if (!aberto || !listRef.current) return;
    const el = listRef.current.children[ativoIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [ativoIdx, aberto]);

  function selecionarOpcao(opt: AutocompleteOption) {
    onChange(opt.value, opt);
    setAberto(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const total = opcoesFiltradas.length;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!aberto) {
        setAberto(true);
        setAtivoIdx(0);
      } else if (total > 0) {
        setAtivoIdx((prev) => (prev + 1) % total);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberto) {
        setAberto(true);
        setAtivoIdx(Math.max(0, total - 1));
      } else if (total > 0) {
        setAtivoIdx((prev) => (prev - 1 + total) % total);
      }
      return;
    }
    if (e.key === 'Enter' && aberto) {
      if (total > 0 && opcoesFiltradas[ativoIdx]) {
        e.preventDefault();
        selecionarOpcao(opcoesFiltradas[ativoIdx]);
      } else if (mostrarOpcaoNovoValor) {
        e.preventDefault();
        setAberto(false);
      }
      return;
    }
    if (e.key === 'Tab' && aberto) {
      // Autocompleta rapidamente com o primeiro/destacado item quando o usuário está digitando
      if (value.trim() && total > 0 && opcoesFiltradas[ativoIdx]) {
        const alvo = opcoesFiltradas[ativoIdx];
        if (normalizarBusca(alvo.value) !== normalizarBusca(value)) {
          onChange(alvo.value, alvo);
        }
      }
      setAberto(false);
      return;
    }
    if (e.key === 'Escape' && aberto) {
      e.preventDefault();
      setAberto(false);
    }
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={aberto}
        aria-autocomplete="list"
        aria-label={ariaLabel}
        required={required}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onFocus={() => setAberto(true)}
        onClick={() => setAberto(true)}
        onChange={(e) => {
          onChange(e.target.value);
          if (!aberto) setAberto(true);
        }}
        onKeyDown={handleKeyDown}
        className="w-full min-h-[38px] pl-3 pr-14 py-1.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-900/20 focus:border-blue-900"
      />

      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
        {value && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              onChange('');
              setAberto(true);
              inputRef.current?.focus();
            }}
            aria-label="Limpar campo"
            title="Limpar"
            className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          onClick={() => {
            setAberto((v) => !v);
            inputRef.current?.focus();
          }}
          aria-label="Abrir lista de opções"
          title="Ver opções"
          className="p-1 text-slate-500 hover:text-blue-900 hover:bg-slate-100 rounded"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform duration-150 ${aberto ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {aberto && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl overflow-hidden">
          <ul
            ref={listRef}
            role="listbox"
            className="max-h-56 overflow-y-auto divide-y divide-slate-100 py-0.5"
          >
            {opcoesFiltradas.length === 0 && !mostrarOpcaoNovoValor ? (
              <li className="px-3 py-2.5 text-xs text-slate-500 text-center">{emptyMessage}</li>
            ) : (
              opcoesFiltradas.slice(0, 60).map((opt, idx) => {
                const selecionado = normalizarBusca(value) === normalizarBusca(opt.value);
                const destacado = idx === ativoIdx;
                return (
                  <li
                    key={`${opt.value}__${opt.sublabel || ''}`}
                    role="option"
                    aria-selected={selecionado}
                    onMouseEnter={() => setAtivoIdx(idx)}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      selecionarOpcao(opt);
                    }}
                    className={`px-3 py-2 cursor-pointer text-xs flex items-center justify-between gap-2 transition-colors ${
                      destacado
                        ? 'bg-blue-50 text-blue-950'
                        : selecionado
                          ? 'bg-slate-50 text-slate-900'
                          : 'text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">
                        {renderTextoDestacado(opt.value, value)}
                      </p>
                      {opt.sublabel && (
                        <p className="text-[11px] text-slate-500 truncate">{opt.sublabel}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span className="text-[10px] font-semibold text-blue-800 bg-blue-100/80 px-1.5 py-0.5 rounded">
                          {opt.badge}
                        </span>
                      )}
                      {selecionado && <Check className="w-3.5 h-3.5 text-blue-900" />}
                    </div>
                  </li>
                );
              })
            )}

            {mostrarOpcaoNovoValor && (
              <li
                role="option"
                aria-selected={false}
                onPointerDown={(e) => {
                  e.preventDefault();
                  onChange(value.trim());
                  setAberto(false);
                }}
                className="px-3 py-2 cursor-pointer text-xs text-blue-900 bg-slate-50/70 hover:bg-blue-50 flex items-center gap-1.5 font-medium"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  Usar novo nome: <strong className="font-semibold">"{value.trim()}"</strong>
                </span>
              </li>
            )}
          </ul>
          {opcoesFiltradas.length > 0 && (
            <div className="px-3 py-1 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-400 flex items-center justify-between">
              <span>{opcoesFiltradas.length} opção(ões)</span>
              <span>↑↓ navegar · Enter/Tab selecionar</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
