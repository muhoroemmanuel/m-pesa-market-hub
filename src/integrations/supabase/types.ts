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
      delivery_codes: {
        Row: {
          attempts: number
          code: string
          code_hash: string | null
          created_at: string
          order_id: string
        }
        Insert: {
          attempts?: number
          code: string
          code_hash?: string | null
          created_at?: string
          order_id: string
        }
        Update: {
          attempts?: number
          code?: string
          code_hash?: string | null
          created_at?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "delivery_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          order_id: string | null
          read: boolean
          title: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          order_id?: string | null
          read?: boolean
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          order_id?: string | null
          read?: boolean
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          id: string
          name: string
          order_id: string
          price: number
          product_id: string
          qty: number
          ready: boolean
          seller_id: string
        }
        Insert: {
          id?: string
          name: string
          order_id: string
          price: number
          product_id: string
          qty: number
          ready?: boolean
          seller_id: string
        }
        Update: {
          id?: string
          name?: string
          order_id?: string
          price?: number
          product_id?: string
          qty?: number
          ready?: boolean
          seller_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          at: string
          id: string
          order_id: string
          status: string
        }
        Insert: {
          at?: string
          id?: string
          order_id: string
          status: string
        }
        Update: {
          at?: string
          id?: string
          order_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          address_area: string
          address_building: string
          address_landmark: string
          address_street: string
          created_at: string
          customer_id: string
          customer_name: string
          delivery_fee: number
          delivery_lat: number | null
          delivery_lng: number | null
          id: string
          location: string
          phone: string
          receipt: string
          rider_id: string | null
          rider_name: string | null
          rider_phone: string | null
          status: string
          total: number
          updated_at: string
        }
        Insert: {
          address_area?: string
          address_building?: string
          address_landmark?: string
          address_street?: string
          created_at?: string
          customer_id: string
          customer_name: string
          delivery_fee?: number
          delivery_lat?: number | null
          delivery_lng?: number | null
          id?: string
          location: string
          phone: string
          receipt?: string
          rider_id?: string | null
          rider_name?: string | null
          rider_phone?: string | null
          status?: string
          total: number
          updated_at?: string
        }
        Update: {
          address_area?: string
          address_building?: string
          address_landmark?: string
          address_street?: string
          created_at?: string
          customer_id?: string
          customer_name?: string
          delivery_fee?: number
          delivery_lat?: number | null
          delivery_lng?: number | null
          id?: string
          location?: string
          phone?: string
          receipt?: string
          rider_id?: string | null
          rider_name?: string | null
          rider_phone?: string | null
          status?: string
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
      products: {
        Row: {
          category: string
          created_at: string
          description: string
          id: string
          image: string
          name: string
          price: number
          rating: number
          reviews: number
          seller_id: string
          stock: number
          updated_at: string
        }
        Insert: {
          category: string
          created_at?: string
          description?: string
          id?: string
          image: string
          name: string
          price: number
          rating?: number
          reviews?: number
          seller_id: string
          stock?: number
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string
          id?: string
          image?: string
          name?: string
          price?: number
          rating?: number
          reviews?: number
          seller_id?: string
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "sellers"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string
          id: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rider_payouts: {
        Row: {
          amount: number
          created_at: string
          id: string
          order_id: string
          rider_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          order_id: string
          rider_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          order_id?: string
          rider_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rider_payouts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      riders: {
        Row: {
          created_at: string
          is_active: boolean
          is_available: boolean
          name: string
          phone: string
          user_id: string
          zone: string
        }
        Insert: {
          created_at?: string
          is_active?: boolean
          is_available?: boolean
          name: string
          phone?: string
          user_id: string
          zone?: string
        }
        Update: {
          created_at?: string
          is_active?: boolean
          is_available?: boolean
          name?: string
          phone?: string
          user_id?: string
          zone?: string
        }
        Relationships: []
      }
      sellers: {
        Row: {
          approved: boolean
          created_at: string
          description: string
          id: string
          location: string
          name: string
          owner_user_id: string | null
          phone: string
          pickup_lat: number | null
          pickup_lng: number | null
          products_offered: string
          registration_number: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          seller_type: string
          status: string
          submitted_at: string
          updated_at: string
          verified: boolean
        }
        Insert: {
          approved?: boolean
          created_at?: string
          description?: string
          id?: string
          location?: string
          name: string
          owner_user_id?: string | null
          phone?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          products_offered?: string
          registration_number?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_type?: string
          status?: string
          submitted_at?: string
          updated_at?: string
          verified?: boolean
        }
        Update: {
          approved?: boolean
          created_at?: string
          description?: string
          id?: string
          location?: string
          name?: string
          owner_user_id?: string | null
          phone?: string
          pickup_lat?: number | null
          pickup_lng?: number | null
          products_offered?: string
          registration_number?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          seller_type?: string
          status?: string
          submitted_at?: string
          updated_at?: string
          verified?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "sellers_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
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
          role: Database["public"]["Enums"]["app_role"]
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
      [_ in never]: never
    }
    Functions: {
      _assign_order: {
        Args: { p_order_id: string; p_rider: string }
        Returns: undefined
      }
      _dispatch_to_rider: { Args: { p_rider: string }; Returns: undefined }
      _next_free_rider: { Args: never; Returns: string }
      _rider_is_free: { Args: { p_rider: string }; Returns: boolean }
      admin_assign_rider: {
        Args: { p_order_id: string; p_rider: string }
        Returns: undefined
      }
      admin_upsert_rider: {
        Args: {
          p_active: boolean
          p_email: string
          p_name: string
          p_phone: string
          p_zone: string
        }
        Returns: string
      }
      advance_delivery: { Args: { p_order_id: string }; Returns: string }
      can_view_order: { Args: { _order_id: string }; Returns: boolean }
      claim_order: { Args: { p_order_id: string }; Returns: undefined }
      confirm_delivery: {
        Args: { p_code: string; p_order_id: string }
        Returns: number
      }
      get_delivery_code: { Args: { p_order_id: string }; Returns: string }
      get_order_pickups: {
        Args: { p_order_id: string }
        Returns: {
          lat: number
          lng: number
          location: string
          name: string
          phone: string
          seller_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_active_rider: { Args: { _uid: string }; Returns: boolean }
      mark_order_items_ready: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      place_order: {
        Args: {
          p_customer_name: string
          p_items: Json
          p_location: string
          p_phone: string
          p_receipt: string
        }
        Returns: string
      }
      place_order_v2: {
        Args: {
          p_area: string
          p_building: string
          p_customer_name: string
          p_items: Json
          p_landmark: string
          p_lat: number
          p_lng: number
          p_phone: string
          p_receipt: string
          p_street: string
        }
        Returns: string
      }
      review_seller_application: {
        Args: { p_decision: string; p_reason?: string; p_seller_id: string }
        Returns: undefined
      }
      set_rider_availability: {
        Args: { p_available: boolean }
        Returns: undefined
      }
      submit_seller_application:
        | {
            Args: {
              p_description: string
              p_location: string
              p_name: string
              p_phone: string
              p_products_offered: string
              p_registration_number: string
            }
            Returns: string
          }
        | {
            Args: {
              p_business_type: string
              p_description: string
              p_location: string
              p_name: string
              p_phone: string
              p_products_offered: string
              p_registration_number: string
            }
            Returns: string
          }
    }
    Enums: {
      app_role: "shopper" | "seller" | "delivery" | "admin"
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
    Enums: {
      app_role: ["shopper", "seller", "delivery", "admin"],
    },
  },
} as const
