
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "app_user": {
                  Row: {
                    "active": boolean,"created_at": string,"full_name": string,"id": string,"language": string,"phone": string | null,"role": Database["public"]['Enums']["app_role"]
                  }
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"full_name": string,"id": string,"language"?: string,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"full_name"?: string,"id"?: string,"language"?: string,"phone"?: string | null,"role"?: Database["public"]['Enums']["app_role"]
                  }
                  Relationships: [
                    
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"after": Json | null,"at": string,"before": Json | null,"id": number,"row_id": string,"table_name": string,"user_id": string | null
                  }
                  Insert: {
                    "action": string,"after"?: Json | null,"at"?: string,"before"?: Json | null,"id"?: never,"row_id": string,"table_name": string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"after"?: Json | null,"at"?: string,"before"?: Json | null,"id"?: never,"row_id"?: string,"table_name"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"client": {
                  Row: {
                    "created_at": string,"external_id": string | null,"id": string,"name": string,"phone": string | null,"rank": Database["public"]['Enums']["client_rank"],"type": Database["public"]['Enums']["client_type"]
                  }
                  Insert: {
                    "created_at"?: string,"external_id"?: string | null,"id"?: string,"name": string,"phone"?: string | null,"rank"?: Database["public"]['Enums']["client_rank"],"type"?: Database["public"]['Enums']["client_type"]
                  }
                  Update: {
                    "created_at"?: string,"external_id"?: string | null,"id"?: string,"name"?: string,"phone"?: string | null,"rank"?: Database["public"]['Enums']["client_rank"],"type"?: Database["public"]['Enums']["client_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_rank_fkey"
      columns: ["rank"]
isOneToOne: false
      referencedRelation: "rank_rule"
      referencedColumns: ["rank"]
    }
                  ]
                },"damage_record": {
                  Row: {
                    "charged_tnd": number | null,"decided_at": string,"decided_by": string | null,"event_id": string,"id": string,"unit_id": string,"waived": boolean
                  }
                  Insert: {
                    "charged_tnd"?: number | null,"decided_at"?: string,"decided_by"?: string | null,"event_id": string,"id"?: string,"unit_id": string,"waived"?: boolean
                  }
                  Update: {
                    "charged_tnd"?: number | null,"decided_at"?: string,"decided_by"?: string | null,"event_id"?: string,"id"?: string,"unit_id"?: string,"waived"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "damage_record_decided_by_fkey"
      columns: ["decided_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "damage_record_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "damage_record_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    },{
      foreignKeyName: "damage_record_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "damage_record_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["id"]
    }
                  ]
                },"event": {
                  Row: {
                    "city": string | null,"client_id": string,"code": string,"created_at": string,"created_by": string | null,"deposit_deducted_tnd": number | null,"deposit_received_at": string | null,"deposit_tnd": number,"event_date": string,"id": string,"kind": string,"name": string,"out_date": string,"return_date": string,"status": Database["public"]['Enums']["event_status"],"venue": string | null
                  }
                  Insert: {
                    "city"?: string | null,"client_id": string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"deposit_deducted_tnd"?: number | null,"deposit_received_at"?: string | null,"deposit_tnd"?: number,"event_date": string,"id"?: string,"kind"?: string,"name": string,"out_date": string,"return_date": string,"status"?: Database["public"]['Enums']["event_status"],"venue"?: string | null
                  }
                  Update: {
                    "city"?: string | null,"client_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"deposit_deducted_tnd"?: number | null,"deposit_received_at"?: string | null,"deposit_tnd"?: number,"event_date"?: string,"id"?: string,"kind"?: string,"name"?: string,"out_date"?: string,"return_date"?: string,"status"?: Database["public"]['Enums']["event_status"],"venue"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_client_id_fkey"
      columns: ["client_id"]
isOneToOne: false
      referencedRelation: "client"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    }
                  ]
                },"inspection": {
                  Row: {
                    "client_time": string | null,"created_at": string,"damage_tags": (Database["public"]['Enums']["damage_tag"])[],"event_id": string | null,"grade_after": Database["public"]['Enums']["grade"],"grade_before": Database["public"]['Enums']["grade"],"grade_reviewed": Database["public"]['Enums']["grade"] | null,"id": string,"inspector_id": string | null,"note": string | null,"photos": (string)[],"review_status": Database["public"]['Enums']["review_status"],"reviewed_at": string | null,"reviewer_id": string | null,"unit_id": string
                  }
                  Insert: {
                    "client_time"?: string | null,"created_at"?: string,"damage_tags"?: (Database["public"]['Enums']["damage_tag"])[],"event_id"?: string | null,"grade_after": Database["public"]['Enums']["grade"],"grade_before"?: Database["public"]['Enums']["grade"],"grade_reviewed"?: Database["public"]['Enums']["grade"] | null,"id"?: string,"inspector_id"?: string | null,"note"?: string | null,"photos"?: (string)[],"review_status"?: Database["public"]['Enums']["review_status"],"reviewed_at"?: string | null,"reviewer_id"?: string | null,"unit_id": string
                  }
                  Update: {
                    "client_time"?: string | null,"created_at"?: string,"damage_tags"?: (Database["public"]['Enums']["damage_tag"])[],"event_id"?: string | null,"grade_after"?: Database["public"]['Enums']["grade"],"grade_before"?: Database["public"]['Enums']["grade"],"grade_reviewed"?: Database["public"]['Enums']["grade"] | null,"id"?: string,"inspector_id"?: string | null,"note"?: string | null,"photos"?: (string)[],"review_status"?: Database["public"]['Enums']["review_status"],"reviewed_at"?: string | null,"reviewer_id"?: string | null,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inspection_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspection_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    },{
      foreignKeyName: "inspection_inspector_id_fkey"
      columns: ["inspector_id"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspection_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inspection_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "inspection_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["id"]
    }
                  ]
                },"item_category": {
                  Row: {
                    "code_prefix": string,"created_at": string,"cut_margin_mm": number,"id": string,"kerf_mm": number,"last_number": number,"name_ar": string | null,"name_en": string | null,"name_fr": string
                  }
                  Insert: {
                    "code_prefix": string,"created_at"?: string,"cut_margin_mm"?: number,"id"?: string,"kerf_mm"?: number,"last_number"?: number,"name_ar"?: string | null,"name_en"?: string | null,"name_fr": string
                  }
                  Update: {
                    "code_prefix"?: string,"created_at"?: string,"cut_margin_mm"?: number,"id"?: string,"kerf_mm"?: number,"last_number"?: number,"name_ar"?: string | null,"name_en"?: string | null,"name_fr"?: string
                  }
                  Relationships: [
                    
                  ]
                },"item_type": {
                  Row: {
                    "archived": boolean,"buffer_days_after": number,"buffer_days_before": number,"category_id": string,"consumable": boolean,"created_at": string,"description": string | null,"home_location_id": string | null,"id": string,"images": NonNullable<Json>,"length_mm": number | null,"low_stock_threshold": number | null,"name_ar": string | null,"name_en": string | null,"name_fr": string,"premium": boolean,"public_ref": string | null,"repair_cost_tnd": number,"replacement_value_tnd": number,"thickness_mm": number | null,"tracking_mode": Database["public"]['Enums']["tracking_mode"],"uom": string,"width_mm": number | null
                  }
                  Insert: {
                    "archived"?: boolean,"buffer_days_after"?: number,"buffer_days_before"?: number,"category_id": string,"consumable"?: boolean,"created_at"?: string,"description"?: string | null,"home_location_id"?: string | null,"id"?: string,"images"?: NonNullable<Json>,"length_mm"?: number | null,"low_stock_threshold"?: number | null,"name_ar"?: string | null,"name_en"?: string | null,"name_fr": string,"premium"?: boolean,"public_ref"?: string | null,"repair_cost_tnd"?: number,"replacement_value_tnd"?: number,"thickness_mm"?: number | null,"tracking_mode"?: Database["public"]['Enums']["tracking_mode"],"uom"?: string,"width_mm"?: number | null
                  }
                  Update: {
                    "archived"?: boolean,"buffer_days_after"?: number,"buffer_days_before"?: number,"category_id"?: string,"consumable"?: boolean,"created_at"?: string,"description"?: string | null,"home_location_id"?: string | null,"id"?: string,"images"?: NonNullable<Json>,"length_mm"?: number | null,"low_stock_threshold"?: number | null,"name_ar"?: string | null,"name_en"?: string | null,"name_fr"?: string,"premium"?: boolean,"public_ref"?: string | null,"repair_cost_tnd"?: number,"replacement_value_tnd"?: number,"thickness_mm"?: number | null,"tracking_mode"?: Database["public"]['Enums']["tracking_mode"],"uom"?: string,"width_mm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "item_type_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "item_category"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "item_type_home_location_id_fkey"
      columns: ["home_location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    }
                  ]
                },"kit": {
                  Row: {
                    "archived": boolean,"created_at": string,"id": string,"name_ar": string | null,"name_en": string | null,"name_fr": string
                  }
                  Insert: {
                    "archived"?: boolean,"created_at"?: string,"id"?: string,"name_ar"?: string | null,"name_en"?: string | null,"name_fr": string
                  }
                  Update: {
                    "archived"?: boolean,"created_at"?: string,"id"?: string,"name_ar"?: string | null,"name_en"?: string | null,"name_fr"?: string
                  }
                  Relationships: [
                    
                  ]
                },"kit_line": {
                  Row: {
                    "id": string,"item_type_id": string,"kit_id": string,"quantity": number
                  }
                  Insert: {
                    "id"?: string,"item_type_id": string,"kit_id": string,"quantity": number
                  }
                  Update: {
                    "id"?: string,"item_type_id"?: string,"kit_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "kit_line_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_stock"
      referencedColumns: ["item_type_id"]
    },{
      foreignKeyName: "kit_line_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_type"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "kit_line_kit_id_fkey"
      columns: ["kit_id"]
isOneToOne: false
      referencedRelation: "kit"
      referencedColumns: ["id"]
    }
                  ]
                },"label_print_job": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"location_ids": (string)[],"printed_at": string | null,"template": string,"unit_ids": (string)[]
                  }
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"location_ids"?: (string)[],"printed_at"?: string | null,"template"?: string,"unit_ids"?: (string)[]
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"location_ids"?: (string)[],"printed_at"?: string | null,"template"?: string,"unit_ids"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "label_print_job_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    }
                  ]
                },"location": {
                  Row: {
                    "capacity": number | null,"code": string,"created_at": string,"id": string,"kind": Database["public"]['Enums']["location_kind"],"name": string | null,"parent_id": string | null,"segment": string,"sort": number
                  }
                  Insert: {
                    "capacity"?: number | null,"code"?: string,"created_at"?: string,"id"?: string,"kind": Database["public"]['Enums']["location_kind"],"name"?: string | null,"parent_id"?: string | null,"segment": string,"sort"?: number
                  }
                  Update: {
                    "capacity"?: number | null,"code"?: string,"created_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["location_kind"],"name"?: string | null,"parent_id"?: string | null,"segment"?: string,"sort"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "location_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    }
                  ]
                },"movement": {
                  Row: {
                    "client_time": string | null,"device_id": string | null,"event_id": string | null,"from_location_id": string | null,"grade": Database["public"]['Enums']["grade"] | null,"id": string,"kind": Database["public"]['Enums']["movement_kind"],"note": string | null,"offline_batch_id": string | null,"quantity": number | null,"server_time": string,"to_location_id": string | null,"unit_id": string,"user_id": string | null
                  }
                  Insert: {
                    "client_time"?: string | null,"device_id"?: string | null,"event_id"?: string | null,"from_location_id"?: string | null,"grade"?: Database["public"]['Enums']["grade"] | null,"id"?: string,"kind": Database["public"]['Enums']["movement_kind"],"note"?: string | null,"offline_batch_id"?: string | null,"quantity"?: number | null,"server_time"?: string,"to_location_id"?: string | null,"unit_id": string,"user_id"?: string | null
                  }
                  Update: {
                    "client_time"?: string | null,"device_id"?: string | null,"event_id"?: string | null,"from_location_id"?: string | null,"grade"?: Database["public"]['Enums']["grade"] | null,"id"?: string,"kind"?: Database["public"]['Enums']["movement_kind"],"note"?: string | null,"offline_batch_id"?: string | null,"quantity"?: number | null,"server_time"?: string,"to_location_id"?: string | null,"unit_id"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "movement_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movement_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    },{
      foreignKeyName: "movement_from_location_id_fkey"
      columns: ["from_location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movement_to_location_id_fkey"
      columns: ["to_location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movement_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "movement_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movement_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    }
                  ]
                },"provider": {
                  Row: {
                    "address": string | null,"created_at": string,"id": string,"location_id": string,"name": string,"phone": string | null,"service": string
                  }
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"location_id": string,"name": string,"phone"?: string | null,"service"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"location_id"?: string,"name"?: string,"phone"?: string | null,"service"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "provider_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    }
                  ]
                },"rank_rule": {
                  Row: {
                    "max_grade": Database["public"]['Enums']["grade"],"premium": boolean,"rank": Database["public"]['Enums']["client_rank"]
                  }
                  Insert: {
                    "max_grade": Database["public"]['Enums']["grade"],"premium": boolean,"rank": Database["public"]['Enums']["client_rank"]
                  }
                  Update: {
                    "max_grade"?: Database["public"]['Enums']["grade"],"premium"?: boolean,"rank"?: Database["public"]['Enums']["client_rank"]
                  }
                  Relationships: [
                    
                  ]
                },"reservation_line": {
                  Row: {
                    "event_id": string,"id": string,"item_type_id": string,"quantity": number
                  }
                  Insert: {
                    "event_id": string,"id"?: string,"item_type_id": string,"quantity": number
                  }
                  Update: {
                    "event_id"?: string,"id"?: string,"item_type_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "reservation_line_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reservation_line_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    },{
      foreignKeyName: "reservation_line_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_stock"
      referencedColumns: ["item_type_id"]
    },{
      foreignKeyName: "reservation_line_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_type"
      referencedColumns: ["id"]
    }
                  ]
                },"scan_exception": {
                  Row: {
                    "created_at": string,"detail": NonNullable<Json>,"happened_at": string,"id": string,"kind": string,"reason": string,"reported_by": string | null,"resolved_at": string | null,"resolved_by": string | null,"unit_code": string
                  }
                  Insert: {
                    "created_at"?: string,"detail"?: NonNullable<Json>,"happened_at"?: string,"id"?: string,"kind": string,"reason": string,"reported_by"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"unit_code": string
                  }
                  Update: {
                    "created_at"?: string,"detail"?: NonNullable<Json>,"happened_at"?: string,"id"?: string,"kind"?: string,"reason"?: string,"reported_by"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"unit_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scan_exception_reported_by_fkey"
      columns: ["reported_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "scan_exception_resolved_by_fkey"
      columns: ["resolved_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    }
                  ]
                },"service_order": {
                  Row: {
                    "actual_cost_tnd": number | null,"closed_at": string | null,"created_at": string,"created_by": string | null,"estimated_cost_tnd": number | null,"expected_return": string | null,"id": string,"kind": string,"provider_id": string | null,"reason": string | null
                  }
                  Insert: {
                    "actual_cost_tnd"?: number | null,"closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"estimated_cost_tnd"?: number | null,"expected_return"?: string | null,"id": string,"kind": string,"provider_id"?: string | null,"reason"?: string | null
                  }
                  Update: {
                    "actual_cost_tnd"?: number | null,"closed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"estimated_cost_tnd"?: number | null,"expected_return"?: string | null,"id"?: string,"kind"?: string,"provider_id"?: string | null,"reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_order_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_order_provider_id_fkey"
      columns: ["provider_id"]
isOneToOne: false
      referencedRelation: "provider"
      referencedColumns: ["id"]
    }
                  ]
                },"service_order_unit": {
                  Row: {
                    "grade_after": Database["public"]['Enums']["grade"] | null,"order_id": string,"returned_at": string | null,"unit_id": string
                  }
                  Insert: {
                    "grade_after"?: Database["public"]['Enums']["grade"] | null,"order_id": string,"returned_at"?: string | null,"unit_id": string
                  }
                  Update: {
                    "grade_after"?: Database["public"]['Enums']["grade"] | null,"order_id"?: string,"returned_at"?: string | null,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_order_unit_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "service_order"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_order_unit_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "service_order_unit_unit_id_fkey"
      columns: ["unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["id"]
    }
                  ]
                },"slot_count": {
                  Row: {
                    "counted_by": string | null,"created_at": string,"id": string,"location_id": string,"result": NonNullable<Json>
                  }
                  Insert: {
                    "counted_by"?: string | null,"created_at"?: string,"id": string,"location_id": string,"result": NonNullable<Json>
                  }
                  Update: {
                    "counted_by"?: string | null,"created_at"?: string,"id"?: string,"location_id"?: string,"result"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "slot_count_counted_by_fkey"
      columns: ["counted_by"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "slot_count_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    }
                  ]
                },"transformation": {
                  Row: {
                    "created_at": string,"id": string,"operator_id": string | null,"parent_unit_id": string,"photo_path": string | null,"plan": NonNullable<Json>,"usable_mm2": number,"waste_mm2": number
                  }
                  Insert: {
                    "created_at"?: string,"id": string,"operator_id"?: string | null,"parent_unit_id": string,"photo_path"?: string | null,"plan": NonNullable<Json>,"usable_mm2": number,"waste_mm2": number
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"operator_id"?: string | null,"parent_unit_id"?: string,"photo_path"?: string | null,"plan"?: NonNullable<Json>,"usable_mm2"?: number,"waste_mm2"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "transformation_operator_id_fkey"
      columns: ["operator_id"]
isOneToOne: false
      referencedRelation: "app_user"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transformation_parent_unit_id_fkey"
      columns: ["parent_unit_id"]
isOneToOne: true
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "transformation_parent_unit_id_fkey"
      columns: ["parent_unit_id"]
isOneToOne: true
      referencedRelation: "unit"
      referencedColumns: ["id"]
    }
                  ]
                },"unit": {
                  Row: {
                    "acquired_at": string | null,"code": string,"contents_count": number | null,"cost_tnd": number | null,"created_at": string,"damage_tags": (Database["public"]['Enums']["damage_tag"])[],"event_id": string | null,"grade": Database["public"]['Enums']["grade"],"grade_provisional": boolean,"id": string,"is_offcut": boolean,"item_type_id": string,"length_mm": number | null,"location_id": string,"owner": string,"parent_unit_id": string | null,"remaining_length_m": number | null,"status": Database["public"]['Enums']["unit_status"],"thickness_mm": number | null,"width_mm": number | null
                  }
                  Insert: {
                    "acquired_at"?: string | null,"code"?: string,"contents_count"?: number | null,"cost_tnd"?: number | null,"created_at"?: string,"damage_tags"?: (Database["public"]['Enums']["damage_tag"])[],"event_id"?: string | null,"grade"?: Database["public"]['Enums']["grade"],"grade_provisional"?: boolean,"id"?: string,"is_offcut"?: boolean,"item_type_id": string,"length_mm"?: number | null,"location_id": string,"owner"?: string,"parent_unit_id"?: string | null,"remaining_length_m"?: number | null,"status"?: Database["public"]['Enums']["unit_status"],"thickness_mm"?: number | null,"width_mm"?: number | null
                  }
                  Update: {
                    "acquired_at"?: string | null,"code"?: string,"contents_count"?: number | null,"cost_tnd"?: number | null,"created_at"?: string,"damage_tags"?: (Database["public"]['Enums']["damage_tag"])[],"event_id"?: string | null,"grade"?: Database["public"]['Enums']["grade"],"grade_provisional"?: boolean,"id"?: string,"is_offcut"?: boolean,"item_type_id"?: string,"length_mm"?: number | null,"location_id"?: string,"owner"?: string,"parent_unit_id"?: string | null,"remaining_length_m"?: number | null,"status"?: Database["public"]['Enums']["unit_status"],"thickness_mm"?: number | null,"width_mm"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    },{
      foreignKeyName: "unit_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_stock"
      referencedColumns: ["item_type_id"]
    },{
      foreignKeyName: "unit_item_type_id_fkey"
      columns: ["item_type_id"]
isOneToOne: false
      referencedRelation: "item_type"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "unit_parent_unit_id_fkey"
      columns: ["parent_unit_id"]
isOneToOne: false
      referencedRelation: "inspection_queue"
      referencedColumns: ["unit_id"]
    },{
      foreignKeyName: "unit_parent_unit_id_fkey"
      columns: ["parent_unit_id"]
isOneToOne: false
      referencedRelation: "unit"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "event_progress": {
                  Row: {
                    "dispatched": number | null,"event_id": string | null,"picked": number | null,"reserved": number | null,"returned": number | null
                  }
                  Insert: {
                           "dispatched"?: never,"event_id"?: string | null,"picked"?: never,"reserved"?: never,"returned"?: never
                         }
                        Update: {
                           "dispatched"?: never,"event_id"?: string | null,"picked"?: never,"reserved"?: never,"returned"?: never
                         }
                        Relationships: [
                    
                  ]
                },"inspection_queue": {
                  Row: {
                    "event_id": string | null,"returned_at": string | null,"unit_id": string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "movement_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "movement_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "event_progress"
      referencedColumns: ["event_id"]
    }
                  ]
                },"item_stock": {
                  Row: {
                    "item_type_id": string | null,"out_now": number | null,"rentable": number | null,"rentable_a": number | null,"rentable_ab": number | null,"total": number | null
                  }
                  Relationships: [
                    
                  ]
                },"location_fill": {
                  Row: {
                    "location_id": string | null,"units": number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "unit_location_id_fkey"
      columns: ["location_id"]
isOneToOne: false
      referencedRelation: "location"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "add_rack":
{ Args: { "p_capacity": number,"p_levels": number,"p_slots": number,"p_zone": string }; Returns: string
                           },
"count_slot":
{ Args: { "p_codes": (string)[],"p_id": string,"p_slot": string }; Returns: Json
                           },
"cut_unit":
{ Args: { "p_children": Json,"p_id": string,"p_parent": string,"p_plan"?: Json }; Returns: string[]
                           },
"open_service_order":
{ Args: { "p_estimate": number,"p_expected": string,"p_id": string,"p_kind": string,"p_provider": string,"p_reason": string,"p_units": (string)[] }; Returns: undefined
                           },
"reserve_kit":
{ Args: { "p_event": string,"p_kit": string,"p_times": number }; Returns: undefined
                           },
"return_service_unit":
{ Args: { "p_grade": Database["public"]['Enums']["grade"],"p_order": string,"p_unit": string }; Returns: undefined
                           },
"suggest_slot":
{ Args: { "p_unit": string }; Returns: {
              "code": string,"free": number,"id": string
            }[]
                           }
          }
          Enums: {
            "app_role": "admin"|"manager"|"team_lead"|"worker"|"viewer","client_rank": "iron"|"bronze"|"silver"|"gold"|"platinum"|"diamond","client_type": "particulier"|"particulier_plus"|"professionnel","damage_tag": "burnt"|"scratched"|"chipped"|"cracked"|"shattered"|"stained"|"torn"|"wobbly"|"dented"|"missing_part"|"water_damage"|"needs_cleaning","event_status": "reservation"|"picking"|"dispatched"|"returned"|"closed"|"cancelled","grade": "A"|"B"|"C"|"D"|"E"|"F","location_kind": "zone"|"rack"|"level"|"slot"|"floor"|"virtual"|"provider"|"event","movement_kind": "receive"|"put_away"|"move"|"pick"|"dispatch"|"return"|"consume"|"cut"|"service_out"|"service_in"|"write_off"|"relabel"|"count_adjust","review_status": "provisional"|"approved"|"adjusted"|"rejected","tracking_mode": "unit"|"material"|"roll"|"crate","unit_status": "available"|"reserved"|"picked"|"on_event"|"in_inspection"|"in_service"|"transformed"|"missing"|"written_off"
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
            "app_role": ["admin", "manager", "team_lead", "worker", "viewer"],"client_rank": ["iron", "bronze", "silver", "gold", "platinum", "diamond"],"client_type": ["particulier", "particulier_plus", "professionnel"],"damage_tag": ["burnt", "scratched", "chipped", "cracked", "shattered", "stained", "torn", "wobbly", "dented", "missing_part", "water_damage", "needs_cleaning"],"event_status": ["reservation", "picking", "dispatched", "returned", "closed", "cancelled"],"grade": ["A", "B", "C", "D", "E", "F"],"location_kind": ["zone", "rack", "level", "slot", "floor", "virtual", "provider", "event"],"movement_kind": ["receive", "put_away", "move", "pick", "dispatch", "return", "consume", "cut", "service_out", "service_in", "write_off", "relabel", "count_adjust"],"review_status": ["provisional", "approved", "adjusted", "rejected"],"tracking_mode": ["unit", "material", "roll", "crate"],"unit_status": ["available", "reserved", "picked", "on_event", "in_inspection", "in_service", "transformed", "missing", "written_off"]
          }
        }
} as const
