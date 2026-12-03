import crypto from 'crypto';
import { Pool } from 'pg';

export interface ResearchTableSchema {
  tableName: string;
  conflictKeys: string[];
  columns: readonly string[];
  jsonbColumns: ReadonlySet<string>;
  arrayColumns: ReadonlySet<string>;
}

export const RESEARCH_TABLE_SCHEMAS: Record<string, ResearchTableSchema> = {
  saved_literature: {
    tableName: 'saved_literature',
    conflictKeys: ['id'],
    columns: [
      'id', 'title', 'authors', 'year', 'doi', 'venue', 'citationCount', 'abstract',
      'isOpenAccess', 'pdfUrl', 'oaUrl', 'url', 'sourceApi', 'savedAt',
      'lit_json_id', 'storage_node_url', 'search_index', 'search_all',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set(['authors']),
    arrayColumns: new Set(),
  },
  brainstorming: {
    tableName: 'brainstorming',
    conflictKeys: ['id'],
    columns: [
      'id', 'label', 'roughIdea', 'proposedTitle', 'problemStatement', 'researchGap',
      'researchQuestion', 'methodology', 'population', 'keywords', 'pillars',
      'proposedAbstract', 'externalRefs', 'internalRefs', 'isFavorite', 'isUsed',
      'session_status', 'target_language', 'exploration_angles', 'title_proposals',
      'key_variables', 'investigation_questions', 'discussion_pillars',
      'openalex_queries', 'recommended_references', 'scratchpad_notes',
      'linked_research_id', 'field_translations', 'brainstorming_json_id',
      'storage_node_url', 'pillars_count', 'refs_total_count', 'refs_selected_count',
      'search_index', 'search_all', 'createdAt', 'updatedAt',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set([
      'exploration_angles', 'title_proposals', 'key_variables',
      'investigation_questions', 'discussion_pillars', 'openalex_queries',
      'recommended_references', 'field_translations',
    ]),
    arrayColumns: new Set(['keywords', 'pillars', 'externalRefs', 'internalRefs']),
  },
  review_projects: {
    tableName: 'review_projects',
    conflictKeys: ['id'],
    columns: [
      'id', 'title', 'label', 'review_type', 'central_question', 'topic',
      'inclusion_criteria', 'exclusion_criteria', 'include_keywords', 'exclude_keywords',
      'citation_style', 'status', 'review_json_id', 'corpus_json_id', 'storage_node_url',
      'is_favorite', 'search_all',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set(),
    arrayColumns: new Set(['include_keywords', 'exclude_keywords']),
  },
  review_items: {
    tableName: 'review_items',
    conflictKeys: ['id'],
    columns: [
      'id', 'project_id', 'library_item_id', 'source_origin', 'pdf_eligibility',
      'title', 'authors', 'year', 'journal_name', 'doi', 'pmid', 'arxiv_id', 'url',
      'abstract', 'keywords', 'screening_status', 'exclusion_reason', 'is_duplicate',
      'duplicate_of_id', 'reviewer_notes', 'theme_id', 'custom_tags',
      'search_index', 'search_all',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set(),
    arrayColumns: new Set(['authors', 'keywords', 'custom_tags']),
  },
  library_study_cards: {
    tableName: 'library_study_cards',
    conflictKeys: ['id', 'library_item_id', 'review_item_id'],
    columns: [
      'id', 'library_item_id', 'review_item_id', 'coverage_type', 'confidence_level',
      'extraction_status', 'extraction_error', 'manual_locked', 'research_question',
      'study_design', 'methodology', 'sample_scope', 'context_country',
      'variables_or_intervention', 'key_findings', 'limitations', 'future_research',
      'quality_appraisal', 'evidence_quotes', 'compact_summary', 'ai_provider',
      'ai_model', 'card_json_id', 'storage_node_url', 'extracted_at',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set(['key_findings', 'limitations', 'evidence_quotes']),
    arrayColumns: new Set(),
  },
  review_themes: {
    tableName: 'review_themes',
    conflictKeys: ['id'],
    columns: [
      'id', 'project_id', 'name', 'description', 'sort_order', 'review_item_ids',
      'consensus_points', 'contradiction_points', 'methodology_gaps',
      'blueprint_outline', 'synthesis_narrative', 'cited_item_ids', 'is_generated',
      'theme_json_id', 'storage_node_url',
      'created_datetime', 'updated_datetime', 'created_at', 'created_by',
      'created_timezone', 'updated_at', 'updated_by', 'updated_timezone',
    ],
    jsonbColumns: new Set([
      'consensus_points', 'contradiction_points', 'methodology_gaps', 'blueprint_outline',
    ]),
    arrayColumns: new Set(['review_item_ids', 'cited_item_ids']),
  },
};

export const SECONDARY_SQL_FILES = [
  'saved_literature.sql',
  'brainstorming.sql',
  'literature_review.sql',
];

export const RESEARCH_TABLES_MIGRATION_ORDER = [
  'saved_literature',
  'brainstorming',
  'review_projects',
  'review_items',
  'library_study_cards',
  'review_themes',
];

export function quoteIdent(ident: string): string {
  if (/[A-Z]/.test(ident)) return `"${ident}"`;
  return ident;
}

export function resolveAllowedColumn(schema: ResearchTableSchema, requested: string): string | null {
  const clean = requested.trim().replace(/^"|"$/g, '');
  const exact = schema.columns.find((c) => c === clean);
  if (exact) return exact;
  const ci = schema.columns.find((c) => c.toLowerCase() === clean.toLowerCase());
  return ci || null;
}

export function coerceParamValue(schema: ResearchTableSchema, col: string, value: any): any {
  if (schema.jsonbColumns.has(col)) {
    if (value === undefined || value === null) return JSON.stringify([]);
    if (typeof value === 'string') {
      try {
        JSON.parse(value);
        return value;
      } catch {
        return JSON.stringify(value);
      }
    }
    return JSON.stringify(value);
  }
  if (schema.arrayColumns.has(col)) {
    if (!Array.isArray(value)) return [];
    return value.map((v) => String(v ?? ''));
  }
  return value === undefined ? null : value;
}

const neonPools = new Map<string, Pool>();

export function getNeonPool(connectionString: string): Pool {
  const hash = crypto.createHash('sha256').update(connectionString).digest('hex');
  let pool = neonPools.get(hash);
  if (!pool) {
    if (neonPools.size > 4) {
      const oldestKey = neonPools.keys().next().value;
      if (oldestKey) {
        const oldPool = neonPools.get(oldestKey);
        neonPools.delete(oldestKey);
        void oldPool?.end().catch(() => {});
      }
    }
    pool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 4,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 15000,
    });
    neonPools.set(hash, pool);
  }
  return pool;
}
