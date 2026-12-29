"use client";

import { useI18n } from "@/i18n/useI18n";
import { useAndroidBack } from "@/hooks/useAndroidBack";
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, PlusCircle } from 'lucide-react';
import { useDebounce } from '@/hooks/useDebounce';
import InputContainer from './InputContainer';

interface SmartSelectInputProps {
  name: string;
  label: string;
  icon?: React.ElementType;
  multiple?: boolean;
  value: string[];
  onChange: (newItems: string[]) => void;
  fetchSuggestions: (query: string) => Promise<string[]>;
  onCreateNew?: (value: string) => Promise<void>;
  formatNewItem?: (value: string) => string;
  placeholder?: string;
  className?: string;
  rightText?: string;
  rightIcon?: React.ReactNode;
  suggestOnFocus?: boolean;
}

export const SmartSelectInput: React.FC<SmartSelectInputProps> = ({
  name,
  label,
  icon: Icon,
  multiple = false,
  value,
  onChange,
  fetchSuggestions,
  onCreateNew,
  formatNewItem,
  placeholder,
  className,
  rightText,
  rightIcon,
  suggestOnFocus = false,
}) => {
  const { t } = useI18n();
  const [inputValue, setInputValue] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDropdownVisible, setDropdownVisible] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const debouncedSearchTerm = useDebounce(inputValue, 300);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hasSearchTerm = Boolean(inputValue);

  // In the Android review sheet the keyboard resizes the WebView after
  // focus. The browser keeps the input visible but can hide its options.
  useEffect(() => {
    if (!suggestOnFocus || !isDropdownVisible) return;
    const revealOptions = () => {
      const menu = menuRef.current;
      if (!menu || document.activeElement !== inputRef.current) return;
      if (menu.getBoundingClientRect().bottom > window.innerHeight) {
        containerRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    };
    revealOptions();
    window.addEventListener('resize', revealOptions);
    return () => window.removeEventListener('resize', revealOptions);
  }, [suggestOnFocus, isDropdownVisible, suggestions.length, hasSearchTerm]);

  useEffect(() => {
    const fetchAndSetSuggestions = async () => {
      if (!debouncedSearchTerm && !suggestOnFocus) {
        setSuggestions([]);
        return;
      }
      setIsLoading(true);
      try {
        const fetched = await fetchSuggestions(debouncedSearchTerm);
        const filtered = fetched.filter(s => !value.includes(s));
        setSuggestions(filtered);
      } catch (error) {
        console.error('Failed to fetch suggestions:', error);
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    };

    if (isDropdownVisible) {
      fetchAndSetSuggestions();
    }
  }, [debouncedSearchTerm, fetchSuggestions, value, isDropdownVisible, suggestOnFocus]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setDropdownVisible(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = useCallback((item: string) => {
    if (!item || value.includes(item)) return;

    const newValues = multiple ? [...value, item] : [item];
    onChange(newValues);
    setInputValue('');
    setSuggestions([]);
    if (!multiple || suggestOnFocus) {
      setDropdownVisible(false);
    }
    if (suggestOnFocus) inputRef.current?.blur();
    else inputRef.current?.focus();
  }, [multiple, value, onChange, suggestOnFocus]);

  const handleCreateNew = async () => {
    if (!inputValue.trim() || !onCreateNew) return;
    const valueToCreate = formatNewItem ? formatNewItem(inputValue.trim()) : inputValue.trim();
    await onCreateNew(valueToCreate);
    handleSelect(valueToCreate);
  };

  const handleRemove = (itemToRemove: string) => {
    onChange(value.filter(item => item !== itemToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'Backspace':
        if (!inputValue && multiple && value.length > 0) {
          handleRemove(value[value.length - 1]);
        }
        break;
      case 'ArrowDown':
        e.preventDefault();
        setDropdownVisible(true);
        setActiveIndex(prev => {
          const numItems = wouldCreateNew ? suggestions.length + 1 : suggestions.length;
          return Math.min(prev + 1, numItems - 1);
        });
        break;
      case 'ArrowUp':
        e.preventDefault();
        setDropdownVisible(true);
        setActiveIndex(prev => Math.max(prev - 1, -1));
        break;
      case 'Enter':
        e.preventDefault();
        if (activeIndex > -1) {
          if (activeIndex < suggestions.length) {
            handleSelect(suggestions[activeIndex]);
          } else if (wouldCreateNew) {
            handleCreateNew();
          }
        } else if (inputValue.trim()) {
          const exactMatch = suggestions.find(s => s.toLowerCase() === inputValue.toLowerCase());
          if (exactMatch) {
            handleSelect(exactMatch);
          } else if (wouldCreateNew) {
            handleCreateNew();
          }
        }
        setActiveIndex(-1);
        break;
      case 'Escape':
        setDropdownVisible(false);
        setActiveIndex(-1);
        break;
      default:
        setActiveIndex(-1);
        break;
    }
  };

  const wouldCreateNew = onCreateNew && inputValue && !suggestions.some(s => s.toLowerCase() === inputValue.toLowerCase());
  useAndroidBack(isDropdownVisible && (suggestions.length > 0 || !!wouldCreateNew), () => setDropdownVisible(false));

  const renderSuggestionHighlight = (suggestion: string) => {
    const index = suggestion.toLowerCase().indexOf(inputValue.toLowerCase());
    if (index === -1) return <span>{suggestion}</span>;

    const start = suggestion.substring(0, index);
    const match = suggestion.substring(index, index + inputValue.length);
    const end = suggestion.substring(index + inputValue.length);

    return (
      <>
        {start}
        <span className="font-bold text-ink-link">{match}</span>
        {end}
      </>
    );
  };

  return (
    <div ref={containerRef} className={`relative ${className || ''}`}>
      <InputContainer
        leftIcon={Icon}
        rightAdornment={
          rightText || rightIcon ? (
            <div className="flex items-center gap-1">
              {rightText && <span className="text-ink-tertiary whitespace-nowrap">{rightText}</span>}
              {rightIcon}
            </div>
          ) : undefined
        }
        className="h-auto min-h-14 py-3 items-start"
        contentClassName="gap-2 flex-wrap items-start"
      >
        <div className="flex w-full gap-2 flex-wrap items-center" onClick={() => inputRef.current?.focus()}>
          {value.map((item, i) => (
            <span key={`${name}-chip-${item}-${i}`} className="flex items-center gap-1.5 max-w-full bg-surface-hover text-ink-primary text-sm font-medium px-2 py-1 rounded-md">
              <span className="min-w-0 break-words">{item}</span>
              {(multiple || suggestOnFocus) && (
                <button type="button" aria-label={t("Remove {item}", { item })} onClick={() => handleRemove(item)} className="shrink-0 text-ink-tertiary hover:text-ink-primary">
                  <X size={14} />
                </button>
              )}
            </span>
          ))}
          <input
            ref={inputRef}
            id={name}
            type="text"
            value={inputValue}
            onChange={e => {
              setInputValue(e.target.value)
              setDropdownVisible(true)
            }}
            onFocus={() => setDropdownVisible(true)}
            onKeyDown={handleKeyDown}
            size={1}
            className={`flex-1 basis-0 min-w-[5rem] bg-transparent outline-none placeholder:text-ink-secondary ${value.length > 0 || inputValue ? 'font-medium text-ink-primary' : 'font-normal text-ink-primary'}`}
            placeholder={value.length === 0 ? placeholder : ''}
            autoComplete="off"
            aria-label={label}
          />
        </div>
      </InputContainer>
      <AnimatePresence>
        {isDropdownVisible && (suggestions.length > 0 || wouldCreateNew) && (
          <motion.div
            ref={menuRef}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-full left-0 right-0 mt-1 bg-surface-raised border border-border-default rounded-lg shadow-raised z-20 max-h-60 overflow-y-auto"
          >
            {isLoading && <div className="px-3 py-2 text-sm text-ink-secondary">{t("Loading...")}</div>}
            {!isLoading && suggestions.map((s, i) => (
              <button
                key={`${name}-suggestion-${s}-${i}`}
                type="button"
                onClick={() => handleSelect(s)}
                className={`w-full text-start px-3 py-2 text-sm ${activeIndex === i ? 'bg-surface-hover text-ink-primary' : 'text-ink-primary hover:bg-surface-hover'}`}
              >
                {renderSuggestionHighlight(s)}
              </button>
            ))}
            {!isLoading && wouldCreateNew && (
              <button
                type="button"
                onClick={handleCreateNew}
                className={`w-full text-start px-3 py-2 text-sm flex items-center gap-2 ${activeIndex === suggestions.length ? 'bg-surface-hover text-ink-primary' : 'text-ink-primary hover:bg-surface-hover'}`}
              >
                <PlusCircle size={16} />
                <span>{t("Add '{item}'", { item: inputValue })}</span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
  ;
