"use client";

import { useI18n } from "@/i18n/useI18n";
import { motion } from "framer-motion";
import { CreditCard } from "lucide-react";
import { Chip } from "@/components/Chip";

interface Card {
  cardId: string;
  cardName: string;
  isArchived?: boolean;
}

interface CardFilterProps {
  cards: Card[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  leadingSlot?: React.ReactNode;
}

export const CardFilter = ({ cards, selectedCardId, onSelectCard, leadingSlot }: CardFilterProps) => {
  const { t } = useI18n();
  return (
    <div className="py-4 border-t border-border-subtle">
      <div 
        style={{
          overflowX: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          WebkitOverflowScrolling: 'touch',
          paddingLeft: '16px',
          paddingRight: '16px'
        }}
        className=""
      >
        <div 
          style={{
            display: 'flex',
            gap: '8px',
            width: 'max-content',
            minWidth: '100%'
          }}
        >
          {leadingSlot && (
            <div className="flex items-center gap-2 flex-shrink-0 pe-2">
              <div className="flex-shrink-0 whitespace-nowrap">
                {leadingSlot}
              </div>
              <div className="w-px h-5 bg-border-subtle" aria-hidden="true" />
            </div>
          )}
          <motion.div
            whileTap={{ scale: 0.95 }}
            onClick={() => onSelectCard(null)}
            className="flex-shrink-0 whitespace-nowrap cursor-pointer"
            role="button"
            aria-pressed={selectedCardId === null}
          >
            <Chip variant={selectedCardId === null ? 'enabled' : 'default'}>
              {t("All")}
            </Chip>
          </motion.div>
          {[...cards].sort((a, b) => (a.isArchived ? 1 : 0) - (b.isArchived ? 1 : 0)).map((card) => (
            <motion.div
              key={card.cardId}
              whileTap={{ scale: 0.95 }}
              onClick={() => onSelectCard(card.cardId)}
              className="flex-shrink-0 whitespace-nowrap cursor-pointer"
              role="button"
              aria-pressed={selectedCardId === card.cardId}
            >
              <Chip
                variant={selectedCardId === card.cardId ? 'enabled' : 'default'}
                leftIcon={<CreditCard size={16} />}
              >
                {card.cardName}
              </Chip>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
} 
