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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      audit_events: {
        Row: {
          action: string
          actor_role: string
          actor_user_id: string
          correlation_id: string | null
          created_at: string
          department_id: string | null
          entity: string
          entity_id: string | null
          id: string
          ip: unknown
          payload: Json
          reason: string | null
          request_id: string | null
          user_agent: string | null
        }
        Insert: {
          action: string
          actor_role: string
          actor_user_id: string
          correlation_id?: string | null
          created_at?: string
          department_id?: string | null
          entity: string
          entity_id?: string | null
          id?: string
          ip?: unknown
          payload?: Json
          reason?: string | null
          request_id?: string | null
          user_agent?: string | null
        }
        Update: {
          action?: string
          actor_role?: string
          actor_user_id?: string
          correlation_id?: string | null
          created_at?: string
          department_id?: string | null
          entity?: string
          entity_id?: string | null
          id?: string
          ip?: unknown
          payload?: Json
          reason?: string | null
          request_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      batches: {
        Row: {
          batch_number: string
          created_at: string
          expiry_date: string | null
          id: string
          manufacture_date: string | null
          metadata_update_reason: string | null
          metadata_updated_at: string | null
          metadata_updated_by: string | null
          product_id: string
          quantity: number
          unit_cost: number
        }
        Insert: {
          batch_number: string
          created_at?: string
          expiry_date?: string | null
          id?: string
          manufacture_date?: string | null
          metadata_update_reason?: string | null
          metadata_updated_at?: string | null
          metadata_updated_by?: string | null
          product_id: string
          quantity?: number
          unit_cost: number
        }
        Update: {
          batch_number?: string
          created_at?: string
          expiry_date?: string | null
          id?: string
          manufacture_date?: string | null
          metadata_update_reason?: string | null
          metadata_updated_at?: string | null
          metadata_updated_by?: string | null
          product_id?: string
          quantity?: number
          unit_cost?: number
        }
        Relationships: [
          {
            foreignKeyName: "batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      department_batch_stock: {
        Row: {
          batch_id: string
          created_at: string
          department_id: string
          id: string
          product_id: string
          quantity: number
          updated_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          department_id: string
          id?: string
          product_id: string
          quantity?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          department_id?: string
          id?: string
          product_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_batch_stock_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      department_features: {
        Row: {
          created_at: string
          department_id: string
          enabled: boolean
          feature_key: string
          id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          enabled?: boolean
          feature_key: string
          id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          enabled?: boolean
          feature_key?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_features_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      department_stock: {
        Row: {
          created_at: string
          department_id: string
          id: string
          product_id: string
          quantity: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          product_id: string
          quantity?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          product_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      departments: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_central_warehouse: boolean
          manager_id: string | null
          name: string
          type: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_central_warehouse?: boolean
          manager_id?: string | null
          name: string
          type?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_central_warehouse?: boolean
          manager_id?: string | null
          name?: string
          type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      event_logs: {
        Row: {
          created_at: string
          description: string
          entity: string
          entity_id: string | null
          event_type: string
          id: string
          metadata: Json | null
          user_id: string | null
          user_name: string | null
        }
        Insert: {
          created_at?: string
          description: string
          entity: string
          entity_id?: string | null
          event_type: string
          id?: string
          metadata?: Json | null
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          created_at?: string
          description?: string
          entity?: string
          entity_id?: string | null
          event_type?: string
          id?: string
          metadata?: Json | null
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: []
      }
      finance_month_closings: {
        Row: {
          adjustments_qty: number
          adjustments_value_mzn: number
          closing_qty: number
          closing_value_mzn: number
          consumption_qty: number
          consumption_value_mzn: number
          created_at: string
          created_by: string | null
          department_id: string
          id: string
          inbound_qty: number
          inbound_value_mzn: number
          month: string
          opening_qty: number
          opening_value_mzn: number
          outbound_qty: number
          outbound_value_mzn: number
          sales_cogs_mzn: number
          sales_qty: number
        }
        Insert: {
          adjustments_qty?: number
          adjustments_value_mzn?: number
          closing_qty?: number
          closing_value_mzn?: number
          consumption_qty?: number
          consumption_value_mzn?: number
          created_at?: string
          created_by?: string | null
          department_id: string
          id?: string
          inbound_qty?: number
          inbound_value_mzn?: number
          month: string
          opening_qty?: number
          opening_value_mzn?: number
          outbound_qty?: number
          outbound_value_mzn?: number
          sales_cogs_mzn?: number
          sales_qty?: number
        }
        Update: {
          adjustments_qty?: number
          adjustments_value_mzn?: number
          closing_qty?: number
          closing_value_mzn?: number
          consumption_qty?: number
          consumption_value_mzn?: number
          created_at?: string
          created_by?: string | null
          department_id?: string
          id?: string
          inbound_qty?: number
          inbound_value_mzn?: number
          month?: string
          opening_qty?: number
          opening_value_mzn?: number
          outbound_qty?: number
          outbound_value_mzn?: number
          sales_cogs_mzn?: number
          sales_qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_month_closings_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      import_job_rows: {
        Row: {
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          job_id: string
          raw_row: Json
          row_hash: string
          row_index: number
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          job_id: string
          raw_row: Json
          row_hash: string
          row_index: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          job_id?: string
          raw_row?: Json
          row_hash?: string
          row_index?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_job_rows_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "import_jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      import_jobs: {
        Row: {
          applied_rows: number
          created_at: string
          created_by: string | null
          failed_rows: number
          filename: string | null
          id: string
          source_file_hash: string
          status: string
          total_rows: number
          updated_at: string
        }
        Insert: {
          applied_rows?: number
          created_at?: string
          created_by?: string | null
          failed_rows?: number
          filename?: string | null
          id?: string
          source_file_hash: string
          status?: string
          total_rows?: number
          updated_at?: string
        }
        Update: {
          applied_rows?: number
          created_at?: string
          created_by?: string | null
          failed_rows?: number
          filename?: string | null
          id?: string
          source_file_hash?: string
          status?: string
          total_rows?: number
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          fingerprint: string | null
          id: string
          link: string | null
          message: string
          metadata: Json | null
          priority: string
          read: boolean
          resolved_at: string | null
          target_department_id: string | null
          target_roles: string[] | null
          title: string
          type: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          fingerprint?: string | null
          id?: string
          link?: string | null
          message: string
          metadata?: Json | null
          priority?: string
          read?: boolean
          resolved_at?: string | null
          target_department_id?: string | null
          target_roles?: string[] | null
          title: string
          type: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity_id?: string | null
          entity_type?: string | null
          fingerprint?: string | null
          id?: string
          link?: string | null
          message?: string
          metadata?: Json | null
          priority?: string
          read?: boolean
          resolved_at?: string | null
          target_department_id?: string | null
          target_roles?: string[] | null
          title?: string
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      pharmacy_coverage: {
        Row: {
          department_id: string
          user_id: string
        }
        Insert: {
          department_id: string
          user_id: string
        }
        Update: {
          department_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pharmacy_coverage_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category_id: string | null
          created_at: string
          current_stock: number | null
          description: string | null
          id: string
          max_stock: number | null
          metadata_update_reason: string | null
          metadata_updated_at: string | null
          metadata_updated_by: string | null
          min_stock: number | null
          name: string
          sku: string | null
          supplier_id: string | null
          unit: string | null
          unit_price: number | null
          updated_at: string
        }
        Insert: {
          category_id?: string | null
          created_at?: string
          current_stock?: number | null
          description?: string | null
          id?: string
          max_stock?: number | null
          metadata_update_reason?: string | null
          metadata_updated_at?: string | null
          metadata_updated_by?: string | null
          min_stock?: number | null
          name: string
          sku?: string | null
          supplier_id?: string | null
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
        }
        Update: {
          category_id?: string | null
          created_at?: string
          current_stock?: number | null
          description?: string | null
          id?: string
          max_stock?: number | null
          metadata_update_reason?: string | null
          metadata_updated_at?: string | null
          metadata_updated_by?: string | null
          min_stock?: number | null
          name?: string
          sku?: string | null
          supplier_id?: string | null
          unit?: string | null
          unit_price?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      requisition_items: {
        Row: {
          created_at: string
          id: string
          product_id: string
          quantity_adjustment_reason: string | null
          quantity_approved: number | null
          quantity_dispatched: number
          quantity_received: number
          quantity_rejected: number
          quantity_requested: number
          quantity_suggested: number
          requisition_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          product_id: string
          quantity_adjustment_reason?: string | null
          quantity_approved?: number | null
          quantity_dispatched?: number
          quantity_received?: number
          quantity_rejected?: number
          quantity_requested: number
          quantity_suggested?: number
          requisition_id: string
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string
          quantity_adjustment_reason?: string | null
          quantity_approved?: number | null
          quantity_dispatched?: number
          quantity_received?: number
          quantity_rejected?: number
          quantity_requested?: number
          quantity_suggested?: number
          requisition_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "requisition_items_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_items_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_requisition_transfer_qty"
            referencedColumns: ["requisition_id"]
          },
        ]
      }
      requisitions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          closed_at: string | null
          closed_by: string | null
          closed_reason: string | null
          closure_comment: string | null
          closure_reason: string | null
          created_at: string
          department_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          is_proactive: boolean
          notes: string | null
          received_at: string | null
          received_by: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejected_comment: string | null
          rejected_reason: string | null
          rejection_reason: string | null
          requester_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_reason?: string | null
          closure_comment?: string | null
          closure_reason?: string | null
          created_at?: string
          department_id: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          is_proactive?: boolean
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejected_comment?: string | null
          rejected_reason?: string | null
          rejection_reason?: string | null
          requester_id: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_reason?: string | null
          closure_comment?: string | null
          closure_reason?: string | null
          created_at?: string
          department_id?: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          is_proactive?: boolean
          notes?: string | null
          received_at?: string | null
          received_by?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejected_comment?: string | null
          rejected_reason?: string | null
          rejection_reason?: string | null
          requester_id?: string
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requisitions_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      sale_items: {
        Row: {
          batch_id: string | null
          created_at: string
          id: string
          line_total: number
          margin: number
          movement_id: string | null
          product_id: string
          quantity: number
          sale_id: string
          unit_cost: number
          unit_price: number
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          id?: string
          line_total: number
          margin: number
          movement_id?: string | null
          product_id: string
          quantity: number
          sale_id: string
          unit_cost: number
          unit_price: number
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          id?: string
          line_total?: number
          margin?: number
          movement_id?: string | null
          product_id?: string
          quantity?: number
          sale_id?: string
          unit_cost?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "sale_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_movement_id_fkey"
            columns: ["movement_id"]
            isOneToOne: false
            referencedRelation: "stock_movements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "sale_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "sale_items_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          created_at: string
          created_by: string | null
          department_id: string
          discount: number
          id: string
          subtotal: number | null
          tax: number
          total: number
          vat_amount: number | null
          vat_rate: number | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          department_id: string
          discount?: number
          id?: string
          subtotal?: number | null
          tax?: number
          total?: number
          vat_amount?: number | null
          vat_rate?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          department_id?: string
          discount?: number
          id?: string
          subtotal?: number | null
          tax?: number
          total?: number
          vat_amount?: number | null
          vat_rate?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          backdated_at: string | null
          backdated_by: string | null
          backdated_reason: string | null
          batch_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          id: string
          line_cost: number
          movement_type: string
          notes: string | null
          product_id: string
          quantity: number
          transfer_group_id: string | null
          unit_cost: number
          unit_price: number | null
        }
        Insert: {
          backdated_at?: string | null
          backdated_by?: string | null
          backdated_reason?: string | null
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          id?: string
          line_cost?: number
          movement_type: string
          notes?: string | null
          product_id: string
          quantity: number
          transfer_group_id?: string | null
          unit_cost?: number
          unit_price?: number | null
        }
        Update: {
          backdated_at?: string | null
          backdated_by?: string | null
          backdated_reason?: string | null
          batch_id?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          id?: string
          line_cost?: number
          movement_type?: string
          notes?: string | null
          product_id?: string
          quantity?: number
          transfer_group_id?: string | null
          unit_cost?: number
          unit_price?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      transfer_items: {
        Row: {
          batch_id: string | null
          created_at: string
          id: string
          product_id: string
          quantity_approved: number
          quantity_dispatched: number
          quantity_received: number
          quantity_rejected: number
          rejection_reason: string | null
          transfer_id: string
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          id?: string
          product_id: string
          quantity_approved?: number
          quantity_dispatched?: number
          quantity_received?: number
          quantity_rejected?: number
          rejection_reason?: string | null
          transfer_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          id?: string
          product_id?: string
          quantity_approved?: number
          quantity_dispatched?: number
          quantity_received?: number
          quantity_rejected?: number
          rejection_reason?: string | null
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_items_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_orphan_transfers"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_receive_without_dispatch"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_requisition_transfer_qty"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_transfer_dispatch_ledger_gap"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_transfer_group_id_missing"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_transfer_invalid_logistics"
            referencedColumns: ["transfer_id"]
          },
          {
            foreignKeyName: "transfer_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_transfer_receive_ledger_gap"
            referencedColumns: ["transfer_id"]
          },
        ]
      }
      transfers: {
        Row: {
          cancelled_at: string | null
          created_at: string
          created_by: string
          dispatched_at: string | null
          id: string
          received_at: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requisition_id: string | null
          source_department_id: string
          status: string
          target_department_id: string
          transfer_group_id: string | null
        }
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          created_by: string
          dispatched_at?: string | null
          id?: string
          received_at?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          requisition_id?: string | null
          source_department_id: string
          status?: string
          target_department_id: string
          transfer_group_id?: string | null
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: string
          dispatched_at?: string | null
          id?: string
          received_at?: string | null
          rejected_at?: string | null
          rejection_reason?: string | null
          requisition_id?: string | null
          source_department_id?: string
          status?: string
          target_department_id?: string
          transfer_group_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "v_integrity_requisition_transfer_qty"
            referencedColumns: ["requisition_id"]
          },
          {
            foreignKeyName: "transfers_source_department_id_fkey"
            columns: ["source_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      user_departments: {
        Row: {
          created_at: string
          department_id: string
          id: string
          is_primary: boolean
          user_id: string
        }
        Insert: {
          created_at?: string
          department_id: string
          id?: string
          is_primary?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          department_id?: string
          id?: string
          is_primary?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_departments_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      v_finance_central_stock_valuation_now: {
        Row: {
          stock_value_mzn: number | null
        }
        Relationships: []
      }
      v_finance_central_warehouse_summary_monthly: {
        Row: {
          inbound_value_mzn: number | null
          month: string | null
          outbound_value_mzn: number | null
        }
        Relationships: []
      }
      v_finance_department_consumption_monthly: {
        Row: {
          consumed_qty_total: number | null
          consumed_value_mzn: number | null
          department_id: string | null
          month: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_finance_department_sales_monthly: {
        Row: {
          cogs_mzn: number | null
          department_id: string | null
          month: string | null
          sold_qty_total: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_finance_department_stock_valuation: {
        Row: {
          department_id: string | null
          stock_qty_total: number | null
          stock_value_mzn: number | null
        }
        Relationships: [
          {
            foreignKeyName: "department_batch_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_finance_department_stock_valuation_product: {
        Row: {
          department_id: string | null
          product_id: string | null
          stock_qty_total: number | null
          stock_value_mzn: number | null
        }
        Relationships: [
          {
            foreignKeyName: "department_batch_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_finance_department_transfers_monthly: {
        Row: {
          direction: string | null
          from_department_id: string | null
          month: string | null
          product_id: string | null
          qty_total: number | null
          to_department_id: string | null
          value_mzn: number | null
        }
        Relationships: []
      }
      v_finance_department_transfers_net_monthly: {
        Row: {
          department_id: string | null
          month: string | null
          net_qty_total: number | null
          net_value_mzn: number | null
        }
        Relationships: []
      }
      v_finance_transfers_pairwise_monthly: {
        Row: {
          from_department_id: string | null
          month: string | null
          qty_total: number | null
          to_department_id: string | null
          value_mzn: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["from_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["to_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_integrity_department_stock_vs_batch: {
        Row: {
          batch_stock_sum: number | null
          delta: number | null
          department_id: string | null
          department_stock_qty: number | null
          product_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "department_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "department_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_integrity_negative_stock: {
        Row: {
          product_id: string | null
          qty: number | null
          ref_id: string | null
          source: string | null
        }
        Relationships: []
      }
      v_integrity_orphan_transfers: {
        Row: {
          created_at: string | null
          requisition_id: string | null
          status: string | null
          transfer_id: string | null
        }
        Insert: {
          created_at?: string | null
          requisition_id?: string | null
          status?: string | null
          transfer_id?: string | null
        }
        Update: {
          created_at?: string | null
          requisition_id?: string | null
          status?: string | null
          transfer_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "v_integrity_requisition_transfer_qty"
            referencedColumns: ["requisition_id"]
          },
        ]
      }
      v_integrity_product_stock_vs_departments: {
        Row: {
          current_stock: number | null
          delta: number | null
          department_stock_sum: number | null
          product_id: string | null
          product_name: string | null
        }
        Relationships: []
      }
      v_integrity_receive_without_dispatch: {
        Row: {
          product_id: string | null
          quantity_dispatched: number | null
          quantity_received: number | null
          transfer_id: string | null
          transfer_item_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_integrity_requisition_transfer_qty: {
        Row: {
          product_id: string | null
          req_approved: number | null
          req_dispatched: number | null
          req_received: number | null
          requisition_id: string | null
          requisition_status: string | null
          tr_approved: number | null
          tr_dispatched: number | null
          tr_received: number | null
          transfer_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "requisition_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_integrity_transfer_dispatch_ledger_gap: {
        Row: {
          gap_qty: number | null
          ledger_out_qty: number | null
          product_id: string | null
          quantity_dispatched: number | null
          source_department_id: string | null
          target_department_id: string | null
          transfer_group_id: string | null
          transfer_id: string | null
          transfer_item_id: string | null
          transfer_status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfers_source_department_id_fkey"
            columns: ["source_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_integrity_transfer_group_id_missing: {
        Row: {
          status: string | null
          total_dispatched: number | null
          total_received: number | null
          transfer_id: string | null
        }
        Relationships: []
      }
      v_integrity_transfer_invalid_logistics: {
        Row: {
          requisition_id: string | null
          source_department_id: string | null
          source_is_central: boolean | null
          status: string | null
          target_department_id: string | null
          target_is_central: boolean | null
          transfer_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "requisitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_requisition_id_fkey"
            columns: ["requisition_id"]
            isOneToOne: true
            referencedRelation: "v_integrity_requisition_transfer_qty"
            referencedColumns: ["requisition_id"]
          },
          {
            foreignKeyName: "transfers_source_department_id_fkey"
            columns: ["source_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfers_target_department_id_fkey"
            columns: ["target_department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_integrity_transfer_receive_ledger_gap: {
        Row: {
          gap_qty: number | null
          ledger_in_qty: number | null
          product_id: string | null
          quantity_dispatched: number | null
          quantity_received: number | null
          transfer_group_id: string | null
          transfer_id: string | null
          transfer_item_id: string | null
          transfer_status: string | null
        }
        Relationships: [
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "transfer_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_inventory_valuation_department: {
        Row: {
          department_id: string | null
          product_id: string | null
          valuation: number | null
        }
        Relationships: [
          {
            foreignKeyName: "department_batch_stock_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_integrity_product_stock_vs_departments"
            referencedColumns: ["product_id"]
          },
          {
            foreignKeyName: "department_batch_stock_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "v_stock_reconciliation_product"
            referencedColumns: ["product_id"]
          },
        ]
      }
      v_monthly_consumption_value: {
        Row: {
          department_id: string | null
          month: string | null
          total_line_cost: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_monthly_transfer_value: {
        Row: {
          department_id: string | null
          month: string | null
          total_line_cost: number | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_department_id_fkey"
            columns: ["department_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id"]
          },
        ]
      }
      v_stock_reconciliation_department: {
        Row: {
          computed_qty_from_movements: number | null
          delta: number | null
          department_id: string | null
          department_stock_qty: number | null
          is_match: boolean | null
          product_id: string | null
        }
        Relationships: []
      }
      v_stock_reconciliation_department_batch: {
        Row: {
          batch_id: string | null
          batch_number: string | null
          computed_qty_from_movements: number | null
          delta: number | null
          department_batch_qty: number | null
          department_id: string | null
          expiry_date: string | null
          is_match: boolean | null
          product_id: string | null
        }
        Relationships: []
      }
      v_stock_reconciliation_product: {
        Row: {
          current_stock: number | null
          delta: number | null
          is_match: boolean | null
          product_id: string | null
          total_qty_from_department_stock: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      can_access_department: {
        Args: { _department_id: string }
        Returns: boolean
      }
      can_manage_stock: { Args: { _department_id: string }; Returns: boolean }
      check_stock_and_batches_for_notifications: { Args: never; Returns: Json }
      create_sale:
        | {
            Args: {
              _department_id: string
              _discount?: number
              _items: Json
              _notes?: string
              _tax?: number
            }
            Returns: {
              created_at: string
              created_by: string | null
              department_id: string
              discount: number
              id: string
              subtotal: number | null
              tax: number
              total: number
              vat_amount: number | null
              vat_rate: number | null
            }
            SetofOptions: {
              from: "*"
              to: "sales"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              _department_id: string
              _discount?: number
              _items: Json
              _notes?: string
              _tax?: number
              _vat_rate?: number
            }
            Returns: {
              created_at: string
              created_by: string | null
              department_id: string
              discount: number
              id: string
              subtotal: number | null
              tax: number
              total: number
              vat_amount: number | null
              vat_rate: number | null
            }
            SetofOptions: {
              from: "*"
              to: "sales"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      create_stock_movement: {
        Args: {
          _batch_id: string
          _department_id: string
          _movement_type: string
          _notes?: string
          _product_id: string
          _quantity: number
          _unit_price: number
        }
        Returns: {
          backdated_at: string | null
          backdated_by: string | null
          backdated_reason: string | null
          batch_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          id: string
          line_cost: number
          movement_type: string
          notes: string | null
          product_id: string
          quantity: number
          transfer_group_id: string | null
          unit_cost: number
          unit_price: number | null
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_finance_valuation_at: {
        Args: { _as_of: string; _department_id: string }
        Returns: {
          qty_total: number
          value_mzn: number
        }[]
      }
      get_current_user_departments: { Args: never; Returns: string[] }
      get_current_user_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_feature: {
        Args: { _department_id: string; _feature_key: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      internal_apply_transfer_ledger_delta: {
        Args: {
          _batch_id: string
          _created_by: string
          _department_id: string
          _movement_type: string
          _notes?: string
          _product_id: string
          _quantity: number
          _transfer_group_id: string
          _transfer_id: string
        }
        Returns: undefined
      }
      internal_consume_transfer_delta_ledger: {
        Args: {
          _batch_id_hint: string
          _created_by: string
          _department_id: string
          _movement_type: string
          _notes?: string
          _product_id: string
          _quantity: number
          _transfer_group_id: string
          _transfer_id: string
        }
        Returns: string
      }
      internal_resolve_central_department_id: { Args: never; Returns: string }
      internal_transfer_ledger_qty: {
        Args: {
          _movement_type: string
          _product_id: string
          _transfer_group_id: string
          _transfer_id: string
        }
        Returns: number
      }
      is_central_department: {
        Args: { _department_id: string }
        Returns: boolean
      }
      is_super_admin: { Args: never; Returns: boolean }
      is_user_in_department: {
        Args: { _department_id: string; _user_id: string }
        Returns: boolean
      }
      notify_batch_expired: {
        Args: {
          _batch_id: string
          _current_quantity: number
          _department_id: string
          _product_id: string
          _product_name: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          fingerprint: string | null
          id: string
          link: string | null
          message: string
          metadata: Json | null
          priority: string
          read: boolean
          resolved_at: string | null
          target_department_id: string | null
          target_roles: string[] | null
          title: string
          type: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "notifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      notify_batch_expiring: {
        Args: {
          _batch_id: string
          _current_quantity: number
          _days_until_expiry: number
          _department_id: string
          _product_id: string
          _product_name: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          fingerprint: string | null
          id: string
          link: string | null
          message: string
          metadata: Json | null
          priority: string
          read: boolean
          resolved_at: string | null
          target_department_id: string | null
          target_roles: string[] | null
          title: string
          type: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "notifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      notify_low_stock: {
        Args: {
          _current_quantity: number
          _department_id: string
          _min_stock: number
          _product_id: string
          _product_name: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          fingerprint: string | null
          id: string
          link: string | null
          message: string
          metadata: Json | null
          priority: string
          read: boolean
          resolved_at: string | null
          target_department_id: string | null
          target_roles: string[] | null
          title: string
          type: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "notifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      notify_upsert: {
        Args: {
          _entity_id?: string
          _entity_type?: string
          _fingerprint?: string
          _link?: string
          _message: string
          _metadata?: Json
          _priority?: string
          _target_department_id?: string
          _target_roles?: string[]
          _title: string
          _type: string
          _user_id?: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          entity_id: string | null
          entity_type: string | null
          fingerprint: string | null
          id: string
          link: string | null
          message: string
          metadata: Json | null
          priority: string
          read: boolean
          resolved_at: string | null
          target_department_id: string | null
          target_roles: string[] | null
          title: string
          type: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "notifications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      resolve_notifications_for_entity: {
        Args: {
          _entity_id: string
          _entity_type: string
          _fingerprint_prefix?: string
        }
        Returns: number
      }
      rpc_audit_log: {
        Args: {
          _action: string
          _correlation_id?: string
          _department_id?: string
          _entity: string
          _entity_id?: string
          _ip?: unknown
          _payload?: Json
          _reason?: string
          _request_id?: string
          _user_agent?: string
        }
        Returns: string
      }
      rpc_backfill_transfer_ledger_gaps: {
        Args: { _dry_run?: boolean; _row_limit?: number }
        Returns: {
          action: string
          gap_qty: number
          message: string
          movement_type: string
          product_id: string
          transfer_id: string
        }[]
      }
      rpc_finance_close_month: {
        Args: { _department_id: string; _month: string }
        Returns: {
          adjustments_qty: number
          adjustments_value_mzn: number
          closing_qty: number
          closing_value_mzn: number
          consumption_qty: number
          consumption_value_mzn: number
          created_at: string
          created_by: string | null
          department_id: string
          id: string
          inbound_qty: number
          inbound_value_mzn: number
          month: string
          opening_qty: number
          opening_value_mzn: number
          outbound_qty: number
          outbound_value_mzn: number
          sales_cogs_mzn: number
          sales_qty: number
        }
        SetofOptions: {
          from: "*"
          to: "finance_month_closings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_finance_department_monthly: {
        Args: { _department_id?: string; _from: string; _to: string }
        Returns: {
          consumed_value_mzn: number
          department_id: string
          month: string
          sales_cogs_mzn: number
          transfer_in_value_mzn: number
          transfer_out_value_mzn: number
        }[]
      }
      rpc_finance_export_department_month: {
        Args: { _department_id: string; _month: string }
        Returns: Json
      }
      rpc_finance_export_org_month: { Args: { _month: string }; Returns: Json }
      rpc_finance_stock_valuation: {
        Args: { _department_id?: string }
        Returns: {
          department_id: string
          product_id: string
          stock_qty_total: number
          stock_value_mzn: number
        }[]
      }
      rpc_import_stock_init_create_job: {
        Args: { _filename: string; _rows: Json; _source_file_hash: string }
        Returns: string
      }
      rpc_import_stock_init_process_job: {
        Args: { _dry_run?: boolean; _job_id: string; _limit?: number }
        Returns: {
          applied_rows: number
          failed_rows: number
          pending_rows: number
        }[]
      }
      rpc_import_stock_init_status: {
        Args: { _job_id: string }
        Returns: {
          applied_rows: number
          failed_rows: number
          job_id: string
          pending_rows: number
          status: string
          total_rows: number
        }[]
      }
      rpc_require_department_role: {
        Args: { _allowed_roles: string[]; _department_id: string }
        Returns: undefined
      }
      rpc_requisition__write_audit_event_if_available: {
        Args: {
          _action: string
          _department_id?: string
          _entity_id: string
          _payload?: Json
          _reason?: string
        }
        Returns: undefined
      }
      rpc_requisition_approve:
        | {
            Args: { _approvals: Json; _requisition_id: string }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { _payload?: Json; _reason?: string; _requisition_id: string }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      rpc_requisition_create: {
        Args: { _department_id: string; _items: Json; _notes?: string; _payload?: Json }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          closed_at: string | null
          closed_by: string | null
          closed_reason: string | null
          closure_comment: string | null
          closure_reason: string | null
          created_at: string
          department_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          is_proactive: boolean
          notes: string | null
          received_at: string | null
          received_by: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejected_comment: string | null
          rejected_reason: string | null
          rejection_reason: string | null
          requester_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "requisitions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_requisition_close_remaining:
        | {
            Args: {
              _audit_reason?: string
              _closure_comment?: string
              _closure_reason: string
              _payload?: Json
              _requisition_id: string
            }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: { _payload?: Json; _reason?: string; _requisition_id: string }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      rpc_requisition_fulfill: {
        Args: {
          _notes?: string
          _requisition_id: string
          _source_department_id: string
        }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          closed_at: string | null
          closed_by: string | null
          closed_reason: string | null
          closure_comment: string | null
          closure_reason: string | null
          created_at: string
          department_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          is_proactive: boolean
          notes: string | null
          received_at: string | null
          received_by: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejected_comment: string | null
          rejected_reason: string | null
          rejection_reason: string | null
          requester_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "requisitions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_requisition_reject:
        | {
            Args: { _payload?: Json; _reason?: string; _requisition_id: string }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              _audit_reason?: string
              _payload?: Json
              _rejected_comment?: string
              _rejected_reason: string
              _requisition_id: string
            }
            Returns: {
              approved_at: string | null
              approved_by: string | null
              closed_at: string | null
              closed_by: string | null
              closed_reason: string | null
              closure_comment: string | null
              closure_reason: string | null
              created_at: string
              department_id: string
              fulfilled_at: string | null
              fulfilled_by: string | null
              id: string
              is_proactive: boolean
              notes: string | null
              received_at: string | null
              received_by: string | null
              rejected_at: string | null
              rejected_by: string | null
              rejected_comment: string | null
              rejected_reason: string | null
              rejection_reason: string | null
              requester_id: string
              status: string
              submitted_at: string | null
              submitted_by: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "requisitions"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      rpc_requisition_submit: {
        Args: { _payload?: Json; _reason?: string; _requisition_id: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          closed_at: string | null
          closed_by: string | null
          closed_reason: string | null
          closure_comment: string | null
          closure_reason: string | null
          created_at: string
          department_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          is_proactive: boolean
          notes: string | null
          received_at: string | null
          received_by: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejected_comment: string | null
          rejected_reason: string | null
          rejection_reason: string | null
          requester_id: string
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "requisitions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_run_operational_integrity_checks: {
        Args: never
        Returns: {
          check_code: string
          details: Json
          issue_count: number
          severity: string
        }[]
      }
      rpc_sale_finalize:
        | {
            Args: {
              _department_id: string
              _discount?: number
              _items: Json
              _notes?: string
              _tax?: number
            }
            Returns: {
              created_at: string
              created_by: string | null
              department_id: string
              discount: number
              id: string
              subtotal: number | null
              tax: number
              total: number
              vat_amount: number | null
              vat_rate: number | null
            }
            SetofOptions: {
              from: "*"
              to: "sales"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              _department_id: string
              _discount?: number
              _items: Json
              _notes?: string
              _tax?: number
              _vat_rate?: number
            }
            Returns: {
              created_at: string
              created_by: string | null
              department_id: string
              discount: number
              id: string
              subtotal: number | null
              tax: number
              total: number
              vat_amount: number | null
              vat_rate: number | null
            }
            SetofOptions: {
              from: "*"
              to: "sales"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      rpc_stock_entry: {
        Args: {
          _batch_id: string
          _department_id: string
          _movement_type: string
          _notes?: string
          _product_id: string
          _quantity: number
          _unit_price: number
        }
        Returns: {
          backdated_at: string | null
          backdated_by: string | null
          backdated_reason: string | null
          batch_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          id: string
          line_cost: number
          movement_type: string
          notes: string | null
          product_id: string
          quantity: number
          transfer_group_id: string | null
          unit_cost: number
          unit_price: number | null
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_stock_exit: {
        Args: {
          _batch_id: string
          _department_id: string
          _movement_type: string
          _notes?: string
          _product_id: string
          _quantity: number
          _unit_price: number
        }
        Returns: {
          backdated_at: string | null
          backdated_by: string | null
          backdated_reason: string | null
          batch_id: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          id: string
          line_cost: number
          movement_type: string
          notes: string | null
          product_id: string
          quantity: number
          transfer_group_id: string | null
          unit_cost: number
          unit_price: number | null
        }
        SetofOptions: {
          from: "*"
          to: "stock_movements"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_stock_reconciliation_report: {
        Args: never
        Returns: {
          computed_qty_from_movements: number
          delta: number
          department_id: string
          department_stock_qty: number
          is_match: boolean
          product_id: string
        }[]
      }
      rpc_stock_reconciliation_report_batch: {
        Args: never
        Returns: {
          batch_id: string
          batch_number: string
          computed_qty_from_movements: number
          delta: number
          department_batch_qty: number
          department_id: string
          expiry_date: string
          is_match: boolean
          product_id: string
        }[]
      }
      rpc_stock_transfer: {
        Args: {
          _batch_id: string
          _from_department_id: string
          _notes?: string
          _product_id: string
          _quantity: number
          _to_department_id: string
          _unit_price: number
        }
        Returns: {
          transfer_in_id: string
          transfer_out_id: string
        }[]
      }
      rpc_superadmin_update_batch_metadata: {
        Args: {
          _batch_id: string
          _batch_number: string
          _expiry_date: string
          _notes?: string
        }
        Returns: {
          batch_number: string
          created_at: string
          expiry_date: string | null
          id: string
          manufacture_date: string | null
          metadata_update_reason: string | null
          metadata_updated_at: string | null
          metadata_updated_by: string | null
          product_id: string
          quantity: number
          unit_cost: number
        }
        SetofOptions: {
          from: "*"
          to: "batches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_superadmin_update_product_metadata:
        | {
            Args: {
              _category_id: string
              _description: string
              _name: string
              _product_id: string
              _sku?: string
              _unit_of_measure: string
            }
            Returns: {
              category_id: string | null
              created_at: string
              current_stock: number | null
              description: string | null
              id: string
              max_stock: number | null
              metadata_update_reason: string | null
              metadata_updated_at: string | null
              metadata_updated_by: string | null
              min_stock: number | null
              name: string
              sku: string | null
              supplier_id: string | null
              unit: string | null
              unit_price: number | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "products"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              _category_id: string
              _description: string
              _name: string
              _notes?: string
              _product_id: string
              _sku?: string
              _unit_of_measure: string
            }
            Returns: {
              category_id: string | null
              created_at: string
              current_stock: number | null
              description: string | null
              id: string
              max_stock: number | null
              metadata_update_reason: string | null
              metadata_updated_at: string | null
              metadata_updated_by: string | null
              min_stock: number | null
              name: string
              sku: string | null
              supplier_id: string | null
              unit: string | null
              unit_price: number | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "products"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      rpc_transfer_dispatch: {
        Args: {
          _audit_reason?: string
          _dispatch_items: Json
          _payload?: Json
          _transfer_id: string
        }
        Returns: {
          cancelled_at: string | null
          created_at: string
          created_by: string
          dispatched_at: string | null
          id: string
          received_at: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requisition_id: string | null
          source_department_id: string
          status: string
          target_department_id: string
          transfer_group_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transfers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_transfer_receive: {
        Args: {
          _audit_reason?: string
          _payload?: Json
          _receive_items: Json
          _transfer_id: string
        }
        Returns: {
          cancelled_at: string | null
          created_at: string
          created_by: string
          dispatched_at: string | null
          id: string
          received_at: string | null
          rejected_at: string | null
          rejection_reason: string | null
          requisition_id: string | null
          source_department_id: string
          status: string
          target_department_id: string
          transfer_group_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "transfers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "manager"
        | "user"
        | "super_admin"
        | "pharmacy_manager"
        | "pharmacy_technician"
        | "department_technician"
        | "director"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "admin",
        "manager",
        "user",
        "super_admin",
        "pharmacy_manager",
        "pharmacy_technician",
        "department_technician",
        "director",
      ],
    },
  },
} as const
