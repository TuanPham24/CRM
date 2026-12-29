
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activities": {
                  Row: {
                    "activity_type": Database["public"]['Enums']["activity_type"],"content": string,"corrects_activity_id": string | null,"created_at": string,"created_by": string | null,"customer_id": string,"id": string,"occurred_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_type"?: Database["public"]['Enums']["activity_type"],"content": string,"corrects_activity_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id": string,"id"?: string,"occurred_at"?: string,"updated_at"?: string
                  }
                  Update: {
                    "activity_type"?: Database["public"]['Enums']["activity_type"],"content"?: string,"corrects_activity_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"id"?: string,"occurred_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "activities_corrects_activity_id_fkey"
      columns: ["corrects_activity_id"]
isOneToOne: false
      referencedRelation: "activities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "activities_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"changes": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"reason": string | null,"record_id": string,"table_name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"changes"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"reason"?: string | null,"record_id": string,"table_name": string,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"changes"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"reason"?: string | null,"record_id"?: string,"table_name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"customers": {
                  Row: {
                    "assigned_at": string | null,"campaign": string | null,"collected_at": string,"company_name": string | null,"consent_at": string | null,"consent_text_version": string | null,"consult_status": Database["public"]['Enums']["consult_status"],"created_at": string,"created_by": string | null,"deleted_at": string | null,"deleted_by": string | null,"email": string | null,"email_normalized": string | null,"expected_close_date": string | null,"full_name": string,"id": string,"job_title": string | null,"last_activity_at": string | null,"legal_basis": Database["public"]['Enums']["legal_basis"],"marketing_consent": boolean,"need_summary": string | null,"owner_id": string | null,"phone": string | null,"phone_normalized": string | null,"potential_level": Database["public"]['Enums']["potential_level"] | null,"province": string | null,"source_id": string | null,"unsubscribed_at": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_at"?: string | null,"campaign"?: string | null,"collected_at"?: string,"company_name"?: string | null,"consent_at"?: string | null,"consent_text_version"?: string | null,"consult_status"?: Database["public"]['Enums']["consult_status"],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"email_normalized"?: never,"expected_close_date"?: string | null,"full_name": string,"id"?: string,"job_title"?: string | null,"last_activity_at"?: string | null,"legal_basis"?: Database["public"]['Enums']["legal_basis"],"marketing_consent"?: boolean,"need_summary"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"phone_normalized"?: never,"potential_level"?: Database["public"]['Enums']["potential_level"] | null,"province"?: string | null,"source_id"?: string | null,"unsubscribed_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "assigned_at"?: string | null,"campaign"?: string | null,"collected_at"?: string,"company_name"?: string | null,"consent_at"?: string | null,"consent_text_version"?: string | null,"consult_status"?: Database["public"]['Enums']["consult_status"],"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"deleted_by"?: string | null,"email"?: string | null,"email_normalized"?: never,"expected_close_date"?: string | null,"full_name"?: string,"id"?: string,"job_title"?: string | null,"last_activity_at"?: string | null,"legal_basis"?: Database["public"]['Enums']["legal_basis"],"marketing_consent"?: boolean,"need_summary"?: string | null,"owner_id"?: string | null,"phone"?: string | null,"phone_normalized"?: never,"potential_level"?: Database["public"]['Enums']["potential_level"] | null,"province"?: string | null,"source_id"?: string | null,"unsubscribed_at"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "customers_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "lead_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"holidays": {
                  Row: {
                    "created_at": string,"created_by": string | null,"holiday_date": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"holiday_date": string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"holiday_date"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"lead_sources": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"is_self_sourced": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_self_sourced"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"is_self_sourced"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ownership_history": {
                  Row: {
                    "action": string,"created_at": string,"created_by": string | null,"customer_id": string,"from_owner_id": string | null,"id": string,"reason": string,"to_owner_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"created_by"?: string | null,"customer_id": string,"from_owner_id"?: string | null,"id"?: string,"reason": string,"to_owner_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string,"from_owner_id"?: string | null,"id"?: string,"reason"?: string,"to_owner_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ownership_history_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_history_from_owner_id_fkey"
      columns: ["from_owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ownership_history_to_owner_id_fkey"
      columns: ["to_owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deactivated_at": string | null,"email": string,"full_name": string,"id": string,"is_active": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deactivated_at"?: string | null,"email"?: string,"full_name"?: string,"id": string,"is_active"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deactivated_at"?: string | null,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"role_change_history": {
                  Row: {
                    "action": string,"created_at": string,"created_by": string,"id": string,"new_value": string | null,"old_value": string | null,"reason": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"created_by": string,"id"?: string,"new_value"?: string | null,"old_value"?: string | null,"reason"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"new_value"?: string | null,"old_value"?: string | null,"reason"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_change_history_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"team_members": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_leader": boolean,"team_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_leader"?: boolean,"team_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_leader"?: boolean,"team_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "team_members_team_id_fkey"
      columns: ["team_id"]
isOneToOne: false
      referencedRelation: "teams"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "team_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"teams": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_roles": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"role": Database["public"]['Enums']["app_role"],"updated_at": string,"updated_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"role": Database["public"]['Enums']["app_role"],"updated_at"?: string,"updated_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"role"?: Database["public"]['Enums']["app_role"],"updated_at"?: string,"updated_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_add_team_member":
{ Args: { "p_is_leader"?: boolean,"p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"admin_create_team":
{ Args: { "p_name": string }; Returns: string
                           },
"admin_remove_team_member":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_user_active":
{ Args: { "p_active": boolean,"p_reason"?: string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_user_role":
{ Args: { "p_reason"?: string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: undefined
                           },
"apply_owner_change":
{ Args: { "p_action": string,"p_customer_id": string,"p_from": string,"p_reason": string,"p_to": string }; Returns: undefined
                           },
"assert_admin_caller":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"current_app_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["app_role"]
                           },
"handover_user_customers":
{ Args: { "p_from_user_id": string,"p_reason": string,"p_to_user_id": string }; Returns: number
                           },
"has_any_role":
{ Args: { "p_roles": (Database["public"]['Enums']["app_role"])[] }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_assignable_owner":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"is_leader_of":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"is_my_leader":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"is_self_sourced":
{ Args: { "p_source_id": string }; Returns: boolean
                           },
"is_team_leader":
{ Args: { "p_team_id": string }; Returns: boolean
                           },
"is_team_member":
{ Args: { "p_team_id": string }; Returns: boolean
                           },
"lead_alerts":
{ Args: { "p_as_of"?: string,"p_limit"?: number,"p_offset"?: number }; Returns: {
              "alert_type": string,"customer_id": string,"owner_id": string,"since": string,"working_days": number
            }[]
                           },
"normalize_email":
{ Args: { "p_email": string }; Returns: string
                           },
"normalize_phone":
{ Args: { "p_phone": string }; Returns: string
                           },
"restore_customer":
{ Args: { "p_customer_id": string,"p_reason": string }; Returns: undefined
                           },
"search_customers":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_query": string }; Returns: {
              "assigned_at": string | null,
"campaign": string | null,
"collected_at": string,
"company_name": string | null,
"consent_at": string | null,
"consent_text_version": string | null,
"consult_status": Database["public"]['Enums']["consult_status"],
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"deleted_by": string | null,
"email": string | null,
"email_normalized": string | null,
"expected_close_date": string | null,
"full_name": string,
"id": string,
"job_title": string | null,
"last_activity_at": string | null,
"legal_basis": Database["public"]['Enums']["legal_basis"],
"marketing_consent": boolean,
"need_summary": string | null,
"owner_id": string | null,
"phone": string | null,
"phone_normalized": string | null,
"potential_level": Database["public"]['Enums']["potential_level"] | null,
"province": string | null,
"source_id": string | null,
"unsubscribed_at": string | null,
"updated_at": string,
"updated_by": string | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "customers"
        isOneToOne: false
        isSetofReturn: true
      } },
"soft_delete_customer":
{ Args: { "p_customer_id": string,"p_reason": string }; Returns: undefined
                           },
"transfer_customer":
{ Args: { "p_customer_id": string,"p_new_owner_id": string,"p_reason": string }; Returns: undefined
                           },
"vn_unaccent":
{ Args: { "p_text": string }; Returns: string
                           },
"working_days_between":
{ Args: { "p_from": string,"p_to": string }; Returns: number
                           }
          }
          Enums: {
            "activity_type": "ghi_chu"|"cuoc_goi"|"gap_mat"|"email"|"tin_nhan"|"khac","app_role": "admin"|"director"|"sale_leader"|"sale"|"marketing","consult_status": "moi"|"da_goi"|"dang_tu_van"|"da_bao_gia"|"hen_lai"|"chot"|"khong_tiem_nang","legal_basis": "consent"|"contract","potential_level": "cao"|"trung_binh"|"thap"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "activity_type": ["ghi_chu", "cuoc_goi", "gap_mat", "email", "tin_nhan", "khac"],"app_role": ["admin", "director", "sale_leader", "sale", "marketing"],"consult_status": ["moi", "da_goi", "dang_tu_van", "da_bao_gia", "hen_lai", "chot", "khong_tiem_nang"],"legal_basis": ["consent", "contract"],"potential_level": ["cao", "trung_binh", "thap"]
          }
        }
} as const
