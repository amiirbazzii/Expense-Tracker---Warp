import { useI18n } from "@/i18n/useI18n";
import { useState } from 'react';
import { toast } from 'sonner';
import { useSettings } from "@/contexts/SettingsContext";
import { useAuth } from '@/contexts/AuthContext';
import localforage from 'localforage';
import { useOfflineFirstData } from './useOfflineFirstData';

export function useDataBackup() {
  const { formatDate, language, t } = useI18n();
  const [isExporting, setIsExporting] = useState(false);
  const { settings } = useSettings();
  const calendar = settings?.calendar ?? "gregorian";
  const { user } = useAuth();
  
  // Use offline-first data hook (automatically falls back to IndexedDB when offline)
  const { 
    expenses: allExpenses, 
    income: allIncome, 
    categories: allCategories, 
    forValues: allForValues, 
    cards: allCards,
    investments,
    isUsingOfflineData,
    hasOfflineBackup,
    offlineBackupDate
  } = useOfflineFirstData();

  const exportAsJSON = async () => {
    setIsExporting(true);
    try {
      if (!allExpenses || !allIncome || !allCategories || !allForValues || !allCards) {
        toast.error(t("No data available. Please create a backup first."));
        setIsExporting(false);
        return;
      }

      const exportData = {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        userId: user?._id,
        dataSource: isUsingOfflineData ? 'IndexedDB Backup' : 'Convex Cloud',
        data: {
          expenses: allExpenses.map(row => ({ ...row, receiptKeys: undefined })),
          income: allIncome,
          categories: allCategories,
          forValues: allForValues,
          cards: allCards,
          investments,
        }
      };
      
      console.log(`JSON export from ${isUsingOfflineData ? 'IndexedDB' : 'Convex'}`);
      console.log('Expenses:', allExpenses.length);
      console.log('Income:', allIncome.length);
      console.log('Categories:', allCategories.length);
      console.log('For Values:', allForValues.length);
      console.log('Cards:', allCards.length);
      
      const dataStr = JSON.stringify(exportData, null, 2);
      const dataBlob = new Blob([dataStr], { type: 'application/json' });
      
      const url = URL.createObjectURL(dataBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `expense-tracker-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      
      toast.success(isUsingOfflineData ? t("Backup exported successfully! (from offline backup)") : t("Backup exported successfully!"));
    } catch (error) {
      console.error('Export failed:', error);
      toast.error(t("Failed to export backup"));
    } finally {
      setIsExporting(false);
    }
  };

  const saveToIndexedDB = async () => {
    setIsExporting(true);
    try {
      if (!allExpenses || !allIncome || !allCategories || !allForValues || !allCards) {
        toast.error(t("No data available to backup."));
        setIsExporting(false);
        return;
      }
      
      if (isUsingOfflineData) {
        toast.info(t("Already using offline data. Backup will overwrite existing backup."));
      }

      const backupData = {
        version: '1.0.0',
        savedAt: new Date().toISOString(),
        userId: user?._id,
        data: {
          expenses: allExpenses.map(row => ({ ...row, receiptKeys: undefined })),
          income: allIncome,
          categories: allCategories,
          forValues: allForValues,
          cards: allCards,
          investments,
        }
      };

      // Save to IndexedDB using localforage
      const backupStorage = localforage.createInstance({
        name: 'ExpenseTrackerBackup',
        storeName: 'backups'
      });

      await backupStorage.setItem('latest_backup', backupData);
      
      console.log('Backup saved to IndexedDB');
      console.log('Expenses:', allExpenses.length);
      console.log('Income:', allIncome.length);
      console.log('Categories:', allCategories.length);
      
      toast.success(t("Backup saved successfully! ({expenses} expenses, {income} income)", { expenses: allExpenses.length, income: allIncome.length }));
    } catch (error) {
      console.error('Save to IndexedDB failed:', error);
      toast.error(t("Failed to save backup to IndexedDB"));
    } finally {
      setIsExporting(false);
    }
  };

  const getLastBackupInfo = async () => {
    try {
      const backupStorage = localforage.createInstance({
        name: 'ExpenseTrackerBackup',
        storeName: 'backups'
      });

      const backup = await backupStorage.getItem('latest_backup') as any;
      if (backup) {
        return {
          date: new Date(backup.savedAt),
          expenseCount: backup.data.expenses?.length || 0,
          incomeCount: backup.data.income?.length || 0
        };
      }
      return null;
    } catch (error) {
      console.error('Failed to get backup info:', error);
      return null;
    }
  };

  const exportAsExcel = async () => {
    setIsExporting(true);
    try {
      if (!allExpenses || !allIncome || !allCategories || !allForValues || !allCards) {
        toast.error(t("No data available. Please create a backup first."));
        setIsExporting(false);
        return;
      }

      console.log(`Excel export from ${isUsingOfflineData ? 'IndexedDB' : 'Convex'}`);
      console.log('Expenses:', allExpenses.length);
      console.log('Income:', allIncome.length);
      console.log('Categories:', allCategories.length);
      console.log('For Values:', allForValues.length);
      console.log('Cards:', allCards.length);
      
      // Create a card lookup map (ID -> Name)
      // Note: getCardBalances returns { cardId, cardName, balance, ... }
      const cardMap = new Map<string, string>();
      (allCards as any[]).forEach((card: any) => {
        cardMap.set(card.cardId, card.cardName);
      });
      
      // Helper function to get card name
      const getCardName = (cardId: string | undefined) => {
        if (!cardId) return t("N/A");
        return cardMap.get(cardId) || cardId;
      };
      
      // Format expenses for Excel
      const expensesData = (allExpenses as any[]).map((exp: any) => ({
        [t("Date")]: formatDate(exp.date, calendar),
        [t("Title")]: exp.title,
        [t("Amount")]: exp.amount,
        [t("Categories")]: Array.isArray(exp.category) ? exp.category.join(', ') : exp.category,
        [t("For")]: Array.isArray(exp.for) ? exp.for.join(', ') : exp.for || t("N/A"),
        [t("Card")]: getCardName(exp.cardId)
      }));
      
      // Format income for Excel
      const incomeData = (allIncome as any[]).map((inc: any) => ({
        [t("Date")]: formatDate(inc.date, calendar),
        [t("Source")]: inc.source,
        [t("Amount")]: inc.amount,
        [t("Category")]: inc.category,
        [t("Card")]: getCardName(inc.cardId),
        [t("Notes")]: inc.notes || ''
      }));
      
      // Format categories for Excel
      const categoriesData = (allCategories as any[]).map((cat: any) => ({
        [t("Name")]: cat.name,
        [t("Type")]: language === "fa" && (cat.type === "income" || cat.type === "expense")
          ? t(cat.type === "income" ? "Income" : "Expense")
          : cat.type || t("N/A")
      }));
      
      // Format cards for Excel
      const cardsData = (allCards as any[]).map((card: any) => ({
        [t("ID")]: card.cardId,
        [t("Name")]: card.cardName || t("Unnamed Card"),
        [t("Balance")]: card.balance || 0,
        [t("Total Income")]: card.totalIncome || 0,
        [t("Total Expenses")]: card.totalExpenses || 0
      }));
      
      // Format for values for Excel
      const forValuesData = (allForValues as any[]).map((fv: any) => ({
        [t("Value")]: fv.value
      }));
      
      // Dynamically import xlsx on the client to avoid SSR bundling
      const XLSX = await import('xlsx');

      // Create workbook
      const wb = XLSX.utils.book_new();
      if (language === "fa") wb.Workbook = { Views: [{ RTL: true }] };
      
      // Add sheets
      const expensesSheet = XLSX.utils.json_to_sheet(expensesData.length > 0 ? expensesData : [{ [t("Message")]: t("No expenses found") }]);
      const incomeSheet = XLSX.utils.json_to_sheet(incomeData.length > 0 ? incomeData : [{ [t("Message")]: t("No income found") }]);
      const categoriesSheet = XLSX.utils.json_to_sheet(categoriesData.length > 0 ? categoriesData : [{ [t("Message")]: t("No categories found") }]);
      const forValuesSheet = XLSX.utils.json_to_sheet(forValuesData.length > 0 ? forValuesData : [{ [t("Message")]: t("No for values found") }]);
      const cardsSheet = XLSX.utils.json_to_sheet(cardsData.length > 0 ? cardsData : [{ [t("Message")]: t("No cards found") }]);
      
      XLSX.utils.book_append_sheet(wb, expensesSheet, t("Expenses"));
      XLSX.utils.book_append_sheet(wb, incomeSheet, t("Income"));
      XLSX.utils.book_append_sheet(wb, categoriesSheet, t("Categories"));
      XLSX.utils.book_append_sheet(wb, forValuesSheet, t("For Values"));
      XLSX.utils.book_append_sheet(wb, cardsSheet, t("Cards"));
      
      if (investments.length) {
        const valuations = investments.map(({ recordedAt, category, currency, value }) => ({
          [t("Updated")]: new Date(recordedAt).toISOString(), [t("Category")]: category,
          [t("Currency")]: currency === "IRR" ? t("Toman") : currency, [t("Value")]: value,
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(valuations), t("Portfolio history"));
        const holdings = investments.flatMap(({ holdings }, i) =>
          holdings.map(({ name, quantity, unit, value }) => ({
            [t("Updated")]: valuations[i][t("Updated")], [t("Category")]: valuations[i][t("Category")],
            [t("Holding")]: name, [t("Quantity")]: quantity, [t("Unit")]: unit, [t("Currency")]: valuations[i][t("Currency")], [t("Value")]: value,
          }))
        );
        if (holdings.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(holdings), t("Holdings"));
      }

      // Generate Excel file
      XLSX.writeFile(wb, `expense-tracker-export-${new Date().toISOString().split('T')[0]}.xlsx`);
      
      toast.success(isUsingOfflineData ? t("Excel file exported successfully! (from offline backup)") : t("Excel file exported successfully!"));
    } catch (error) {
      console.error('Excel export failed:', error);
      toast.error(t("Failed to export Excel file"));
    } finally {
      setIsExporting(false);
    }
  };

  return {
    exportAsJSON,
    exportAsExcel,
    saveToIndexedDB,
    getLastBackupInfo,
    isExporting,
    isUsingOfflineData,
    hasOfflineBackup,
    offlineBackupDate
  };
}
