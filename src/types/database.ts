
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
                },"deal_services": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"deal_stage_history": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deal_id": string,"from_stage": Database["public"]['Enums']["deal_stage"] | null,"id": string,"reason": string | null,"to_stage": Database["public"]['Enums']["deal_stage"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deal_id": string,"from_stage"?: Database["public"]['Enums']["deal_stage"] | null,"id"?: string,"reason"?: string | null,"to_stage": Database["public"]['Enums']["deal_stage"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deal_id"?: string,"from_stage"?: Database["public"]['Enums']["deal_stage"] | null,"id"?: string,"reason"?: string | null,"to_stage"?: Database["public"]['Enums']["deal_stage"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "deal_stage_history_deal_id_fkey"
      columns: ["deal_id"]
isOneToOne: false
      referencedRelation: "deals"
      referencedColumns: ["id"]
    }
                  ]
                },"deals": {
                  Row: {
                    "amount": number | null,"approved_at": string | null,"approved_by": string | null,"contract_signed_date": string | null,"created_at": string,"created_by": string | null,"credited_at": string | null,"credited_to": string | null,"customer_id": string,"deleted_at": string | null,"deleted_by": string | null,"discount_amount": number,"expected_close_date": string | null,"id": string,"list_amount": number,"lost_at": string | null,"lost_note": string | null,"lost_reason": Database["public"]['Enums']["deal_lost_reason"] | null,"owner_id": string | null,"revenue_month": string | null,"service_id": string | null,"stage": Database["public"]['Enums']["deal_stage"],"submitted_at": string | null,"submitted_by": string | null,"title": string,"total_amount": number | null,"updated_at": string,"updated_by": string | null,"vat_amount": number | null,"vat_rate_percent": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: never,"approved_at"?: string | null,"approved_by"?: string | null,"contract_signed_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"credited_at"?: string | null,"credited_to"?: string | null,"customer_id": string,"deleted_at"?: string | null,"deleted_by"?: string | null,"discount_amount"?: number,"expected_close_date"?: string | null,"id"?: string,"list_amount"?: number,"lost_at"?: string | null,"lost_note"?: string | null,"lost_reason"?: Database["public"]['Enums']["deal_lost_reason"] | null,"owner_id"?: string | null,"revenue_month"?: string | null,"service_id"?: string | null,"stage"?: Database["public"]['Enums']["deal_stage"],"submitted_at"?: string | null,"submitted_by"?: string | null,"title": string,"total_amount"?: never,"updated_at"?: string,"updated_by"?: string | null,"vat_amount"?: never,"vat_rate_percent"?: number
                  }
                  Update: {
                    "amount"?: never,"approved_at"?: string | null,"approved_by"?: string | null,"contract_signed_date"?: string | null,"created_at"?: string,"created_by"?: string | null,"credited_at"?: string | null,"credited_to"?: string | null,"customer_id"?: string,"deleted_at"?: string | null,"deleted_by"?: string | null,"discount_amount"?: number,"expected_close_date"?: string | null,"id"?: string,"list_amount"?: number,"lost_at"?: string | null,"lost_note"?: string | null,"lost_reason"?: Database["public"]['Enums']["deal_lost_reason"] | null,"owner_id"?: string | null,"revenue_month"?: string | null,"service_id"?: string | null,"stage"?: Database["public"]['Enums']["deal_stage"],"submitted_at"?: string | null,"submitted_by"?: string | null,"title"?: string,"total_amount"?: never,"updated_at"?: string,"updated_by"?: string | null,"vat_amount"?: never,"vat_rate_percent"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "deals_credited_to_fkey"
      columns: ["credited_to"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "deals_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "deal_services"
      referencedColumns: ["id"]
    }
                  ]
                },"export_logs": {
                  Row: {
                    "created_at": string,"created_by": string,"filters": NonNullable<Json>,"id": string,"row_count": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"filters"?: NonNullable<Json>,"id"?: string,"row_count": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"filters"?: NonNullable<Json>,"id"?: string,"row_count"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"facebook_lead_events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"customer_id": string | null,"form_id": string | null,"id": string,"leadgen_id": string,"page_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"form_id"?: string | null,"id"?: string,"leadgen_id": string,"page_id": string,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"form_id"?: string | null,"id"?: string,"leadgen_id"?: string,"page_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "facebook_lead_events_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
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
                },"import_job_rows": {
                  Row: {
                    "created_at": string,"created_by": string,"customer_id": string | null,"error_code": string | null,"id": string,"job_id": string,"row_number": number,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"customer_id"?: string | null,"error_code"?: string | null,"id"?: string,"job_id": string,"row_number": number,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"customer_id"?: string | null,"error_code"?: string | null,"id"?: string,"job_id"?: string,"row_number"?: number,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_job_rows_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_job_rows_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "import_jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"import_jobs": {
                  Row: {
                    "created_at": string,"created_by": string,"default_source_id": string,"duplicate_rows": number,"error_rows": number,"file_name": string,"finished_at": string | null,"id": string,"inserted_rows": number,"owner_id": string | null,"received_rows": number,"status": string,"total_rows": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by": string,"default_source_id": string,"duplicate_rows"?: number,"error_rows"?: number,"file_name": string,"finished_at"?: string | null,"id"?: string,"inserted_rows"?: number,"owner_id"?: string | null,"received_rows"?: number,"status"?: string,"total_rows": number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"default_source_id"?: string,"duplicate_rows"?: number,"error_rows"?: number,"file_name"?: string,"finished_at"?: string | null,"id"?: string,"inserted_rows"?: number,"owner_id"?: string | null,"received_rows"?: number,"status"?: string,"total_rows"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_jobs_default_source_id_fkey"
      columns: ["default_source_id"]
isOneToOne: false
      referencedRelation: "lead_sources"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "import_jobs_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"lead_forms": {
                  Row: {
                    "campaign": string | null,"consent_text_version": string | null,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"key_hash": string,"key_hint": string,"last_received_at": string | null,"name": string,"received_count": number,"require_consent": boolean,"source_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign"?: string | null,"consent_text_version"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"key_hash": string,"key_hint": string,"last_received_at"?: string | null,"name": string,"received_count"?: number,"require_consent"?: boolean,"source_id": string,"updated_at"?: string
                  }
                  Update: {
                    "campaign"?: string | null,"consent_text_version"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"key_hash"?: string,"key_hint"?: string,"last_received_at"?: string | null,"name"?: string,"received_count"?: number,"require_consent"?: boolean,"source_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lead_forms_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "lead_sources"
      referencedColumns: ["id"]
    }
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
                },"period_locks": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_locked": boolean,"locked_at": string | null,"locked_by": string | null,"period_month": string,"unlocked_at": string | null,"unlocked_by": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_locked"?: boolean,"locked_at"?: string | null,"locked_by"?: string | null,"period_month": string,"unlocked_at"?: string | null,"unlocked_by"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_locked"?: boolean,"locked_at"?: string | null,"locked_by"?: string | null,"period_month"?: string,"unlocked_at"?: string | null,"unlocked_by"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"created_by": string | null,"deactivated_at": string | null,"email": string,"full_name": string,"id": string,"is_active": boolean,"must_change_password": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"deactivated_at"?: string | null,"email"?: string,"full_name"?: string,"id": string,"is_active"?: boolean,"must_change_password"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"deactivated_at"?: string | null,"email"?: string,"full_name"?: string,"id"?: string,"is_active"?: boolean,"must_change_password"?: boolean,"updated_at"?: string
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
                },"social_contacts": {
                  Row: {
                    "channel": string,"created_at": string,"created_by": string | null,"customer_id": string | null,"display_name": string | null,"external_id": string,"first_message_at": string,"first_message_excerpt": string | null,"handled_at": string | null,"handled_by": string | null,"handled_note": string | null,"id": string,"last_message_at": string,"message_count": number,"page_id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"display_name"?: string | null,"external_id": string,"first_message_at"?: string,"first_message_excerpt"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"handled_note"?: string | null,"id"?: string,"last_message_at"?: string,"message_count"?: number,"page_id": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "channel"?: string,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"display_name"?: string | null,"external_id"?: string,"first_message_at"?: string,"first_message_excerpt"?: string | null,"handled_at"?: string | null,"handled_by"?: string | null,"handled_note"?: string | null,"id"?: string,"last_message_at"?: string,"message_count"?: number,"page_id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "social_contacts_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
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
                },"website_lead_events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"customer_id": string | null,"error_code": string | null,"form_id": string,"id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"error_code"?: string | null,"form_id": string,"id"?: string,"status": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"error_code"?: string | null,"form_id"?: string,"id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "website_lead_events_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "website_lead_events_form_id_fkey"
      columns: ["form_id"]
isOneToOne: false
      referencedRelation: "lead_forms"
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
"admin_adjust_won_deal":
{ Args: { "p_contract_signed_date": string,"p_deal_id": string,"p_discount_amount": number,"p_list_amount": number,"p_reason": string,"p_vat_rate_percent": number }; Returns: undefined
                           },
"admin_create_lead_form":
{ Args: { "p_campaign"?: string,"p_consent_text_version"?: string,"p_name": string,"p_require_consent"?: boolean,"p_source_id": string }; Returns: Json
                           },
"admin_create_team":
{ Args: { "p_name": string }; Returns: string
                           },
"admin_prepare_password_reset":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"admin_remove_team_member":
{ Args: { "p_team_id": string,"p_user_id": string }; Returns: undefined
                           },
"admin_rotate_lead_form_key":
{ Args: { "p_id": string }; Returns: string
                           },
"admin_set_user_active":
{ Args: { "p_active": boolean,"p_reason"?: string,"p_user_id": string }; Returns: undefined
                           },
"admin_set_user_role":
{ Args: { "p_reason"?: string,"p_role": Database["public"]['Enums']["app_role"],"p_user_id": string }; Returns: undefined
                           },
"admin_setup_new_user":
{ Args: { "p_role": Database["public"]['Enums']["app_role"],"p_team_id"?: string,"p_user_id": string }; Returns: undefined
                           },
"admin_update_lead_form":
{ Args: { "p_campaign": string,"p_consent_text_version": string,"p_id": string,"p_is_active": boolean,"p_name": string,"p_require_consent": boolean,"p_source_id": string }; Returns: undefined
                           },
"apply_owner_change":
{ Args: { "p_action": string,"p_customer_id": string,"p_from": string,"p_reason": string,"p_to": string }; Returns: undefined
                           },
"approve_deal":
{ Args: { "p_contract_signed_date"?: string,"p_deal_id": string }; Returns: undefined
                           },
"assert_admin_caller":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"assert_import_caller":
{ Args: { "p_owner_id": string }; Returns: string
                           },
"assert_period_open":
{ Args: { "p_date": string }; Returns: undefined
                           },
"assert_signed_date":
{ Args: { "p_date": string }; Returns: undefined
                           },
"assert_social_handler":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"can_approve_deal_of":
{ Args: { "p_owner": string }; Returns: boolean
                           },
"can_work_on_owner":
{ Args: { "p_owner": string }; Returns: boolean
                           },
"clear_must_change_password":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"current_app_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["app_role"]
                           },
"export_customers":
{ Args: { "p_filters"?: Json }; Returns: Json
                           },
"facebook_upsert_customer":
{ Args: { "p_campaign": string,"p_email": string,"p_full_name": string,"p_need"?: string,"p_phone": string }; Returns: {
              "created": boolean,"customer_id": string
            }[]
                           },
"handover_user_customers":
{ Args: { "p_from_user_id": string,"p_reason": string,"p_to_user_id": string }; Returns: number
                           },
"has_any_role":
{ Args: { "p_roles": (Database["public"]['Enums']["app_role"])[] }; Returns: boolean
                           },
"import_check_duplicates":
{ Args: { "p_emails": (string)[],"p_phones": (string)[] }; Returns: {
              "kind": string,"value": string
            }[]
                           },
"import_customers_batch":
{ Args: { "p_job_id": string,"p_rows": Json }; Returns: {
              "error_code": string,"row_number": number,"status": string
            }[]
                           },
"import_finish":
{ Args: { "p_job_id": string }; Returns: {
              "created_at": string,
"created_by": string,
"default_source_id": string,
"duplicate_rows": number,
"error_rows": number,
"file_name": string,
"finished_at": string | null,
"id": string,
"inserted_rows": number,
"owner_id": string | null,
"received_rows": number,
"status": string,
"total_rows": number,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "import_jobs"
        isOneToOne: true
        isSetofReturn: false
      } },
"import_start":
{ Args: { "p_default_source_id": string,"p_file_name": string,"p_owner_id"?: string,"p_total_rows": number }; Returns: string
                           },
"ingest_facebook_lead":
{ Args: { "p_campaign": string,"p_email": string,"p_form_id": string,"p_full_name": string,"p_leadgen_id": string,"p_page_id": string,"p_phone": string }; Returns: string
                           },
"ingest_facebook_message":
{ Args: { "p_page_id": string,"p_phone"?: string,"p_psid": string,"p_sent_at": string,"p_text": string }; Returns: {
              "contact_id": string,"customer_id": string,"needs_name": boolean
            }[]
                           },
"ingest_website_lead":
{ Args: { "p_campaign"?: string,"p_consent"?: boolean,"p_email": string,"p_full_name": string,"p_key_hash": string,"p_marketing_consent"?: boolean,"p_need"?: string,"p_phone": string }; Returns: Json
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
"is_open_deal_stage":
{ Args: { "p_stage": Database["public"]['Enums']["deal_stage"] }; Returns: boolean
                           },
"is_period_locked":
{ Args: { "p_date": string }; Returns: boolean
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
"lead_form_check_input":
{ Args: { "p_campaign": string,"p_consent_version": string,"p_name": string,"p_source_id": string }; Returns: undefined
                           },
"lead_form_key_hash":
{ Args: { "p_key": string }; Returns: string
                           },
"lead_form_new_key":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"led_member_ids":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"lock_deal_row":
{ Args: { "p_deal_id": string }; Returns: {
              "amount": number | null,
"approved_at": string | null,
"approved_by": string | null,
"contract_signed_date": string | null,
"created_at": string,
"created_by": string | null,
"credited_at": string | null,
"credited_to": string | null,
"customer_id": string,
"deleted_at": string | null,
"deleted_by": string | null,
"discount_amount": number,
"expected_close_date": string | null,
"id": string,
"list_amount": number,
"lost_at": string | null,
"lost_note": string | null,
"lost_reason": Database["public"]['Enums']["deal_lost_reason"] | null,
"owner_id": string | null,
"revenue_month": string | null,
"service_id": string | null,
"stage": Database["public"]['Enums']["deal_stage"],
"submitted_at": string | null,
"submitted_by": string | null,
"title": string,
"total_amount": number | null,
"updated_at": string,
"updated_by": string | null,
"vat_amount": number | null,
"vat_rate_percent": number
            }
                          SetofOptions: {
        from: "*"
        to: "deals"
        isOneToOne: true
        isSetofReturn: false
      } },
"lock_period":
{ Args: { "p_month": string,"p_reason": string }; Returns: undefined
                           },
"mark_deal_lost":
{ Args: { "p_deal_id": string,"p_lost_reason": Database["public"]['Enums']["deal_lost_reason"],"p_note"?: string }; Returns: undefined
                           },
"month_start":
{ Args: { "p_date": string }; Returns: string
                           },
"my_revenue_rank":
{ Args: { "p_month": string }; Returns: {
              "deals_won": number,"rank_position": number,"revenue": number,"total_people": number
            }[]
                           },
"normalize_email":
{ Args: { "p_email": string }; Returns: string
                           },
"normalize_phone":
{ Args: { "p_phone": string }; Returns: string
                           },
"reject_deal":
{ Args: { "p_deal_id": string,"p_reason": string }; Returns: undefined
                           },
"require_reason":
{ Args: { "p_reason": string }; Returns: string
                           },
"restore_customer":
{ Args: { "p_customer_id": string,"p_reason": string }; Returns: undefined
                           },
"revenue_month_for":
{ Args: { "p_date": string }; Returns: string
                           },
"revenue_summary":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "deals_won": number,"period_month": string,"revenue": number,"user_id": string
            }[]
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
"set_social_contact_name":
{ Args: { "p_contact_id": string,"p_name": string }; Returns: undefined
                           },
"social_contact_convert":
{ Args: { "p_contact_id": string,"p_email": string,"p_full_name": string,"p_owner_id"?: string,"p_phone": string }; Returns: string
                           },
"social_contact_ignore":
{ Args: { "p_contact_id": string,"p_note": string }; Returns: undefined
                           },
"soft_delete_customer":
{ Args: { "p_customer_id": string,"p_reason": string }; Returns: undefined
                           },
"soft_delete_deal":
{ Args: { "p_deal_id": string,"p_reason": string }; Returns: undefined
                           },
"submit_deal_won":
{ Args: { "p_contract_signed_date": string,"p_deal_id": string }; Returns: undefined
                           },
"transfer_customer":
{ Args: { "p_customer_id": string,"p_new_owner_id": string,"p_reason": string }; Returns: undefined
                           },
"transfer_customers_bulk":
{ Args: { "p_customer_ids": (string)[],"p_new_owner_id": string,"p_reason": string }; Returns: Json
                           },
"unlock_period":
{ Args: { "p_month": string,"p_reason": string }; Returns: undefined
                           },
"vn_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"vn_unaccent":
{ Args: { "p_text": string }; Returns: string
                           },
"working_days_between":
{ Args: { "p_from": string,"p_to": string }; Returns: number
                           }
          }
          Enums: {
            "activity_type": "ghi_chu"|"cuoc_goi"|"gap_mat"|"email"|"tin_nhan"|"khac","app_role": "admin"|"director"|"sale_leader"|"sale"|"marketing","consult_status": "moi"|"da_goi"|"dang_tu_van"|"da_bao_gia"|"hen_lai"|"chot"|"khong_tiem_nang","deal_lost_reason": "gia_cao"|"chon_doi_thu"|"het_nhu_cau"|"khong_lien_lac"|"khac","deal_stage": "moi"|"dang_tu_van"|"da_bao_gia"|"dam_phan"|"cho_duyet"|"thang"|"thua","legal_basis": "consent"|"contract","potential_level": "cao"|"trung_binh"|"thap"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"reporting": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "source_performance":
{ Args: { "p_dimension"?: string,"p_from": string,"p_to": string }; Returns: {
              "label": string,"leads": number,"period_month": string,"revenue": number,"won_customers": number
            }[]
                           }
          }
          Enums: {
            [_ in never]: never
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
            "activity_type": ["ghi_chu", "cuoc_goi", "gap_mat", "email", "tin_nhan", "khac"],"app_role": ["admin", "director", "sale_leader", "sale", "marketing"],"consult_status": ["moi", "da_goi", "dang_tu_van", "da_bao_gia", "hen_lai", "chot", "khong_tiem_nang"],"deal_lost_reason": ["gia_cao", "chon_doi_thu", "het_nhu_cau", "khong_lien_lac", "khac"],"deal_stage": ["moi", "dang_tu_van", "da_bao_gia", "dam_phan", "cho_duyet", "thang", "thua"],"legal_basis": ["consent", "contract"],"potential_level": ["cao", "trung_binh", "thap"]
          }
        },"reporting": {
          Enums: {
            
          }
        }
} as const
