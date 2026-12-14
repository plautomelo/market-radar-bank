export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      asset_provider_mappings: {
        Row: {
          asset_id: string
          created_at: string
          id: string
          provider: string
          provider_asset_id: string
          provider_slug: string | null
          source_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          id?: string
          provider: string
          provider_asset_id: string
          provider_slug?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          id?: string
          provider?: string
          provider_asset_id?: string
          provider_slug?: string | null
          source_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_provider_mappings_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_relationships: {
        Row: {
          asset_id: string
          created_at: string
          description: string | null
          id: string
          related_asset_id: string
          relationship_type: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          description?: string | null
          id?: string
          related_asset_id: string
          relationship_type: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          description?: string | null
          id?: string
          related_asset_id?: string
          relationship_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "asset_relationships_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asset_relationships_related_asset_id_fkey"
            columns: ["related_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          asset_kind: string
          canonical_key: string
          category: string | null
          contract_address: string | null
          created_at: string
          description: string | null
          id: string
          launch_date: string | null
          maturity: string
          name: string
          network_id: string
          slug: string
          status: string
          symbol: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          asset_kind: string
          canonical_key: string
          category?: string | null
          contract_address?: string | null
          created_at?: string
          description?: string | null
          id?: string
          launch_date?: string | null
          maturity?: string
          name: string
          network_id: string
          slug: string
          status?: string
          symbol: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          asset_kind?: string
          canonical_key?: string
          category?: string | null
          contract_address?: string | null
          created_at?: string
          description?: string | null
          id?: string
          launch_date?: string | null
          maturity?: string
          name?: string
          network_id?: string
          slug?: string
          status?: string
          symbol?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assets_network_id_fkey"
            columns: ["network_id"]
            isOneToOne: false
            referencedRelation: "networks"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_automation: {
        Row: {
          enabled: boolean
          job_id: number | null
          last_triggered_at: string | null
          provider: string
          schedule: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          job_id?: number | null
          last_triggered_at?: string | null
          provider: string
          schedule: string
        }
        Update: {
          enabled?: boolean
          job_id?: number | null
          last_triggered_at?: string | null
          provider?: string
          schedule?: string
        }
        Relationships: []
      }
      collection_leases: {
        Row: {
          expires_at: string
          provider: string
          run_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at: string
          provider: string
          run_id: string
        }
        Update: {
          expires_at?: string
          provider?: string
          run_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collection_leases_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "collection_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      collection_runs: {
        Row: {
          data_domain: string
          error_count: number
          error_summary_safe: string | null
          execution_status: string
          finished_at: string | null
          id: string
          provider: string | null
          records_found: number
          records_inserted: number
          records_skipped: number
          records_updated: number
          source_provider: string
          started_at: string
        }
        ComputedFields: never
        Insert: {
          data_domain: string
          error_count?: number
          error_summary_safe?: string | null
          execution_status?: string
          finished_at?: string | null
          id?: string
          provider?: string | null
          records_found?: number
          records_inserted?: number
          records_skipped?: number
          records_updated?: number
          source_provider: string
          started_at?: string
        }
        Update: {
          data_domain?: string
          error_count?: number
          error_summary_safe?: string | null
          execution_status?: string
          finished_at?: string | null
          id?: string
          provider?: string | null
          records_found?: number
          records_inserted?: number
          records_skipped?: number
          records_updated?: number
          source_provider?: string
          started_at?: string
        }
        Relationships: []
      }
      data_quality_issues: {
        Row: {
          description: string
          detected_at: string
          entity_id: string | null
          entity_type: string
          id: string
          issue_type: string
          resolution_status: string
          severity: string
          source_provider: string | null
        }
        ComputedFields: never
        Insert: {
          description: string
          detected_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          issue_type: string
          resolution_status?: string
          severity?: string
          source_provider?: string | null
        }
        Update: {
          description?: string
          detected_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          issue_type?: string
          resolution_status?: string
          severity?: string
          source_provider?: string | null
        }
        Relationships: []
      }
      data_sources: {
        Row: {
          connection_status: string
          created_at: string
          data_domain: string
          id: string
          is_enabled: boolean
          last_checked_at: string | null
          last_error_safe: string | null
          last_success_at: string | null
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connection_status?: string
          created_at?: string
          data_domain: string
          id?: string
          is_enabled?: boolean
          last_checked_at?: string | null
          last_error_safe?: string | null
          last_success_at?: string | null
          provider: string
          updated_at?: string
        }
        Update: {
          connection_status?: string
          created_at?: string
          data_domain?: string
          id?: string
          is_enabled?: boolean
          last_checked_at?: string | null
          last_error_safe?: string | null
          last_success_at?: string | null
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      development_repositories: {
        Row: {
          asset_id: string
          created_at: string
          forks_count: number | null
          id: string
          language: string | null
          last_pushed_at: string | null
          repository_name: string
          repository_owner: string
          repository_url: string
          source_provider: string
          stars_count: number | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          forks_count?: number | null
          id?: string
          language?: string | null
          last_pushed_at?: string | null
          repository_name: string
          repository_owner: string
          repository_url: string
          source_provider?: string
          stars_count?: number | null
        }
        Update: {
          asset_id?: string
          created_at?: string
          forks_count?: number | null
          id?: string
          language?: string | null
          last_pushed_at?: string | null
          repository_name?: string
          repository_owner?: string
          repository_url?: string
          source_provider?: string
          stars_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "development_repositories_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      development_snapshots: {
        Row: {
          collected_at: string
          commits_count: number | null
          contributors_count: number | null
          forks: number | null
          id: string
          open_issues: number | null
          repository_id: string
          source_provider: string
          stars: number | null
        }
        ComputedFields: never
        Insert: {
          collected_at?: string
          commits_count?: number | null
          contributors_count?: number | null
          forks?: number | null
          id?: string
          open_issues?: number | null
          repository_id: string
          source_provider?: string
          stars?: number | null
        }
        Update: {
          collected_at?: string
          commits_count?: number | null
          contributors_count?: number | null
          forks?: number | null
          id?: string
          open_issues?: number | null
          repository_id?: string
          source_provider?: string
          stars?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "development_snapshots_repository_id_fkey"
            columns: ["repository_id"]
            isOneToOne: false
            referencedRelation: "development_repositories"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_experiments: {
        Row: {
          created_at: string
          criteria: NonNullable<Json>
          description: string | null
          experiment_name: string
          historical_period_end: string | null
          historical_period_start: string | null
          hypothesis: string | null
          id: string
          selected_metrics: string[]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          criteria?: NonNullable<Json>
          description?: string | null
          experiment_name: string
          historical_period_end?: string | null
          historical_period_start?: string | null
          hypothesis?: string | null
          id?: string
          selected_metrics?: string[]
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          criteria?: NonNullable<Json>
          description?: string | null
          experiment_name?: string
          historical_period_end?: string | null
          historical_period_start?: string | null
          hypothesis?: string | null
          id?: string
          selected_metrics?: string[]
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      lab_results: {
        Row: {
          asset_id: string | null
          historical_comparison: NonNullable<Json>
          id: string
          lab_run_id: string
          observed_metrics: NonNullable<Json>
          recorded_at: string
          result_description: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id?: string | null
          historical_comparison?: NonNullable<Json>
          id?: string
          lab_run_id: string
          observed_metrics?: NonNullable<Json>
          recorded_at?: string
          result_description?: string | null
        }
        Update: {
          asset_id?: string | null
          historical_comparison?: NonNullable<Json>
          id?: string
          lab_run_id?: string
          observed_metrics?: NonNullable<Json>
          recorded_at?: string
          result_description?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lab_results_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lab_results_lab_run_id_fkey"
            columns: ["lab_run_id"]
            isOneToOne: false
            referencedRelation: "lab_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      lab_runs: {
        Row: {
          end_date: string | null
          error_message_safe: string | null
          execution_status: string
          experiment_id: string
          finished_at: string | null
          id: string
          records_processed: number
          result_summary: string | null
          start_date: string | null
          started_at: string
        }
        ComputedFields: never
        Insert: {
          end_date?: string | null
          error_message_safe?: string | null
          execution_status?: string
          experiment_id: string
          finished_at?: string | null
          id?: string
          records_processed?: number
          result_summary?: string | null
          start_date?: string | null
          started_at?: string
        }
        Update: {
          end_date?: string | null
          error_message_safe?: string | null
          execution_status?: string
          experiment_id?: string
          finished_at?: string | null
          id?: string
          records_processed?: number
          result_summary?: string | null
          start_date?: string | null
          started_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lab_runs_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "lab_experiments"
            referencedColumns: ["id"]
          },
        ]
      }
      market_observations: {
        Row: {
          asset_id: string
          circulating_supply: number | null
          collected_at: string
          granularity: string
          id: string
          market_cap: number | null
          max_supply: number | null
          observed_at: string
          payload_hash: string | null
          price_change_24h: number | null
          price_change_30d: number | null
          price_change_7d: number | null
          price_usd: number | null
          provider_asset_id: string
          source_provider: string
          total_supply: number | null
          volume_24h: number | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          circulating_supply?: number | null
          collected_at?: string
          granularity?: string
          id?: string
          market_cap?: number | null
          max_supply?: number | null
          observed_at: string
          payload_hash?: string | null
          price_change_24h?: number | null
          price_change_30d?: number | null
          price_change_7d?: number | null
          price_usd?: number | null
          provider_asset_id: string
          source_provider: string
          total_supply?: number | null
          volume_24h?: number | null
        }
        Update: {
          asset_id?: string
          circulating_supply?: number | null
          collected_at?: string
          granularity?: string
          id?: string
          market_cap?: number | null
          max_supply?: number | null
          observed_at?: string
          payload_hash?: string | null
          price_change_24h?: number | null
          price_change_30d?: number | null
          price_change_7d?: number | null
          price_usd?: number | null
          provider_asset_id?: string
          source_provider?: string
          total_supply?: number | null
          volume_24h?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "market_observations_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      networks: {
        Row: {
          address_format: string
          chain_id: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          native_asset_code: string | null
          network_family: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address_format?: string
          chain_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          native_asset_code?: string | null
          network_family?: string
          slug: string
          updated_at?: string
        }
        Update: {
          address_format?: string
          chain_id?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          native_asset_code?: string | null
          network_family?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_profiles: {
        Row: {
          asset_id: string
          collected_at: string
          description: string | null
          documentation_url: string | null
          genesis_date: string | null
          headquarters: string | null
          id: string
          maturity_status: string | null
          social_links: NonNullable<Json>
          source_provider: string
          updated_at: string
          website: string | null
          whitepaper_url: string | null
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          collected_at?: string
          description?: string | null
          documentation_url?: string | null
          genesis_date?: string | null
          headquarters?: string | null
          id?: string
          maturity_status?: string | null
          social_links?: NonNullable<Json>
          source_provider: string
          updated_at?: string
          website?: string | null
          whitepaper_url?: string | null
        }
        Update: {
          asset_id?: string
          collected_at?: string
          description?: string | null
          documentation_url?: string | null
          genesis_date?: string | null
          headquarters?: string | null
          id?: string
          maturity_status?: string | null
          social_links?: NonNullable<Json>
          source_provider?: string
          updated_at?: string
          website?: string | null
          whitepaper_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_profiles_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      protocol_asset_links: {
        Row: {
          asset_id: string
          created_at: string
          id: string
          protocol_id: string
          relationship_type: string
          source_provider: string
        }
        ComputedFields: never
        Insert: {
          asset_id: string
          created_at?: string
          id?: string
          protocol_id: string
          relationship_type: string
          source_provider: string
        }
        Update: {
          asset_id?: string
          created_at?: string
          id?: string
          protocol_id?: string
          relationship_type?: string
          source_provider?: string
        }
        Relationships: [
          {
            foreignKeyName: "protocol_asset_links_asset_id_fkey"
            columns: ["asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "protocol_asset_links_protocol_id_fkey"
            columns: ["protocol_id"]
            isOneToOne: false
            referencedRelation: "protocols"
            referencedColumns: ["id"]
          },
        ]
      }
      protocol_snapshots: {
        Row: {
          collected_at: string
          fees_usd: number | null
          id: string
          observed_at: string
          payload_hash: string | null
          protocol_id: string
          revenue_usd: number | null
          source_provider: string
          tvl_usd: number | null
        }
        ComputedFields: never
        Insert: {
          collected_at?: string
          fees_usd?: number | null
          id?: string
          observed_at: string
          payload_hash?: string | null
          protocol_id: string
          revenue_usd?: number | null
          source_provider: string
          tvl_usd?: number | null
        }
        Update: {
          collected_at?: string
          fees_usd?: number | null
          id?: string
          observed_at?: string
          payload_hash?: string | null
          protocol_id?: string
          revenue_usd?: number | null
          source_provider?: string
          tvl_usd?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "protocol_snapshots_protocol_id_fkey"
            columns: ["protocol_id"]
            isOneToOne: false
            referencedRelation: "protocols"
            referencedColumns: ["id"]
          },
        ]
      }
      protocols: {
        Row: {
          blockchain: string | null
          category: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          provider_protocol_id: string
          slug: string
          source_provider: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          blockchain?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          provider_protocol_id: string
          slug: string
          source_provider: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          blockchain?: string | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          provider_protocol_id?: string
          slug?: string
          source_provider?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          created_at: string
          id: string
          role: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      begin_collection: {
        Args: { p_domain: string; p_provider: string }
        Returns: string
      }
      end_collection: {
        Args: { p_provider: string; p_run: string }
        Returns: undefined
      }
      has_role: { Args: { _role: string; _user_id: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
