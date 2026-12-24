export type CompanyStatus =
  | 'Active'
  | 'Amalgamated'
  | 'Strike Off'
  | 'Under Liquidation';

export type EntityType = 'Private' | 'Public';

export interface Company {
  company_number: string;
  name: string;
  old_name: string;
  state: string;
  incorporated: string;
  status: CompanyStatus;
  paid_up_capital_inr: number;
}

export interface IndexedCompany extends Company {
  entityType: EntityType;
  incorporatedYear: number;
  normalizedCin: string;
  normalizedName: string;
  compactName: string;
  coreName: string;
  nameTokens: string[];
  nameCoreTokens: string[];
  normalizedOldName: string;
  compactOldName: string;
  coreOldName: string;
  oldNameTokens: string[];
  oldNameCoreTokens: string[];
  exactNameCount: number;
  coreFamilyKey: string;
  coreFamilyCount: number;
}

export type MatchTier =
  | 'exact_cin'
  | 'partial_cin'
  | 'fuzzy_cin'
  | 'exact_name'
  | 'exact_old_name'
  | 'core_name'
  | 'core_old_name'
  | 'token_name'
  | 'fuzzy_name'
  | 'token_old_name'
  | 'fuzzy_old_name';

export const MATCH_TIER_RANK: Record<MatchTier, number> = {
  exact_cin: 1,
  partial_cin: 2,
  fuzzy_cin: 3,
  exact_name: 4,
  exact_old_name: 5,
  core_name: 6,
  core_old_name: 7,
  token_name: 8,
  fuzzy_name: 9,
  token_old_name: 10,
  fuzzy_old_name: 11,
};

export interface SearchMatch {
  company: IndexedCompany;
  tier: MatchTier;
  matchedField: 'cin' | 'name' | 'old_name';
  isFuzzy: boolean;
  matchedTokens: string[];
  prefixLengths?: Record<string, number>;
  correctionHint?: string;
}

export type SortOption =
  | 'relevance'
  | 'name_asc'
  | 'incorporated_desc'
  | 'incorporated_asc'
  | 'capital_desc';

export interface FilterState {
  states: string[];
  statuses: CompanyStatus[];
}

export interface FacetCount {
  value: string;
  count: number;
}

export interface QueryNotice {
  type: 'long_query_cin_extracted' | 'long_query_truncated' | 'punctuation_only';
  message: string;
  extractedCin?: string;
}

export interface SearchResponse {
  matches: SearchMatch[];
  unfilteredMatchCount: number;
  totalDatasetCount: number;
  stateFacets: FacetCount[];
  statusFacets: FacetCount[];
  suggestions: string[];
  similarOnly?: boolean;
  correction?: string;
  notice: QueryNotice | null;
  effectiveQuery: string;
  exactNameGroupsInResults: number;
}
