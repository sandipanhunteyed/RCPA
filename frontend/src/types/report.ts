export type ReportCatalogItem = {
  key: string;
  title: string;
  description: string;
  category: string;
  required_permission: string;
  available_filters: string[];
  supported_exports: string[];
};

export type ReportColumn = {
  key: string;
  label: string;
};

export type ReportSummaryCard = {
  label: string;
  value: string | number;
  helper?: string | null;
};

export type ReportResult = {
  key: string;
  title: string;
  description: string;
  category: string;
  columns: ReportColumn[];
  rows: Array<Record<string, unknown>>;
  total: number;
  page: number;
  size: number;
  available_filters: string[];
  supported_exports: string[];
  summary_cards: ReportSummaryCard[];
};
