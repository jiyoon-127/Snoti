// supabase/migrations/0001_init.sql, 0002_class_schedule.sql, 0003_placement_reasons.sql 을 손으로 옮겨 적은 타입.
// 실제 프로젝트를 연결한 뒤에는 아래 명령으로 자동 생성된 파일로 통째로 교체하면 된다:
//   npx supabase gen types typescript --project-id <project-id> > src/lib/supabase/types.ts

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          friend_code: string;
          preferred_study_windows: Json | null;
          preferred_daily_max_minutes: number | null;
          preferred_class_duration_minutes: number;
          created_at: string;
          avatar_color: string | null;
          experiment_group: "reasons_shown" | "reasons_hidden";
          bedtime: string | null;
          wake_time: string | null;
          notify_focus_start: boolean;
          notify_morning_summary: boolean;
          notify_evening_reminder: boolean;
          notify_friends: boolean;
          focus_start_enabled_at: string;
          focus_start_auto_off_at: string | null;
          focus_start_daily_limit: number;
        };
        Insert: {
          id: string;
          display_name?: string;
          friend_code?: string;
          preferred_study_windows?: Json | null;
          preferred_daily_max_minutes?: number | null;
          preferred_class_duration_minutes?: number;
          created_at?: string;
          avatar_color?: string | null;
          experiment_group?: "reasons_shown" | "reasons_hidden";
          bedtime?: string | null;
          wake_time?: string | null;
          notify_focus_start?: boolean;
          notify_morning_summary?: boolean;
          notify_evening_reminder?: boolean;
          notify_friends?: boolean;
          focus_start_enabled_at?: string;
          focus_start_auto_off_at?: string | null;
          focus_start_daily_limit?: number;
        };
        Update: {
          id?: string;
          display_name?: string;
          friend_code?: string;
          preferred_study_windows?: Json | null;
          preferred_daily_max_minutes?: number | null;
          preferred_class_duration_minutes?: number;
          created_at?: string;
          avatar_color?: string | null;
          experiment_group?: "reasons_shown" | "reasons_hidden";
          bedtime?: string | null;
          wake_time?: string | null;
          notify_focus_start?: boolean;
          notify_morning_summary?: boolean;
          notify_evening_reminder?: boolean;
          notify_friends?: boolean;
          focus_start_enabled_at?: string;
          focus_start_auto_off_at?: string | null;
          focus_start_daily_limit?: number;
        };
        Relationships: [];
      };
      courses: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          professor: string | null;
          midterm_date: string | null;
          final_date: string | null;
          grade_weight_midterm: number;
          grade_weight_final: number;
          grade_weight_assignment: number;
          grade_weight_other: number;
          weights_needs_review: boolean;
          source_file_name: string | null;
          credit_hours: number | null;
          grade: string | null;
          midterm_scope: string | null;
          midterm_estimated_hours: number | null;
          final_scope: string | null;
          final_estimated_hours: number | null;
          exam_plan_settings: Json;
          created_at: string;
          updated_at: string;
          semester_id: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          professor?: string | null;
          midterm_date?: string | null;
          final_date?: string | null;
          grade_weight_midterm?: number;
          grade_weight_final?: number;
          grade_weight_assignment?: number;
          grade_weight_other?: number;
          weights_needs_review?: boolean;
          source_file_name?: string | null;
          credit_hours?: number | null;
          grade?: string | null;
          midterm_scope?: string | null;
          midterm_estimated_hours?: number | null;
          final_scope?: string | null;
          final_estimated_hours?: number | null;
          exam_plan_settings?: Json;
          created_at?: string;
          updated_at?: string;
          semester_id?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          professor?: string | null;
          midterm_date?: string | null;
          final_date?: string | null;
          grade_weight_midterm?: number;
          grade_weight_final?: number;
          grade_weight_assignment?: number;
          grade_weight_other?: number;
          weights_needs_review?: boolean;
          source_file_name?: string | null;
          credit_hours?: number | null;
          grade?: string | null;
          midterm_scope?: string | null;
          midterm_estimated_hours?: number | null;
          final_scope?: string | null;
          final_estimated_hours?: number | null;
          exam_plan_settings?: Json;
          created_at?: string;
          updated_at?: string;
          semester_id?: string | null;
        };
        Relationships: [];
      };
      assignments: {
        Row: {
          id: string;
          course_id: string;
          title: string;
          due_date: string | null;
          due_time: string | null;
          created_from_calendar_import_id: string | null;
          possible_duplicate_of_assignment_id: string | null;
          is_completed: boolean;
          skip_study_placement: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          title: string;
          due_date?: string | null;
          due_time?: string | null;
          created_from_calendar_import_id?: string | null;
          possible_duplicate_of_assignment_id?: string | null;
          is_completed?: boolean;
          skip_study_placement?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          course_id?: string;
          title?: string;
          due_date?: string | null;
          due_time?: string | null;
          created_from_calendar_import_id?: string | null;
          possible_duplicate_of_assignment_id?: string | null;
          is_completed?: boolean;
          skip_study_placement?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assignments_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assignments_created_from_calendar_import_id_fkey";
            columns: ["created_from_calendar_import_id"];
            isOneToOne: false;
            referencedRelation: "calendar_imports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assignments_possible_duplicate_of_assignment_id_fkey";
            columns: ["possible_duplicate_of_assignment_id"];
            isOneToOne: false;
            referencedRelation: "assignments";
            referencedColumns: ["id"];
          },
        ];
      };
      schedule_blocks: {
        Row: {
          id: string;
          user_id: string;
          course_id: string | null;
          assignment_id: string | null;
          title: string;
          tone: "class" | "study" | "personal" | "routine";
          starts_at: string;
          ends_at: string;
          is_ai_placed: boolean;
          exam_kind: "midterm" | "final" | null;
          is_locked: boolean;
          status: "scheduled" | "completed" | "incomplete";
          estimated_minutes: number | null;
          actual_minutes: number | null;
          perceived_difficulty: number | null;
          placement_reasons: Json | null;
          calendar_import_id: string | null;
          external_uid: string | null;
          possible_duplicate_of_assignment_id: string | null;
          assignment_offer_dismissed_at: string | null;
          external_category: string | null;
          external_title: string | null;
          external_starts_at: string | null;
          external_ends_at: string | null;
          routine_id: string | null;
          completion_method: "focus" | "manual" | "adhoc" | null;
          originally_ai_placed: boolean;
          rebalanced_at: string | null;
          replaced_by_rebalance: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_id?: string | null;
          assignment_id?: string | null;
          title: string;
          tone: "class" | "study" | "personal" | "routine";
          starts_at: string;
          ends_at: string;
          is_ai_placed?: boolean;
          exam_kind?: "midterm" | "final" | null;
          is_locked?: boolean;
          status?: "scheduled" | "completed" | "incomplete";
          estimated_minutes?: number | null;
          actual_minutes?: number | null;
          perceived_difficulty?: number | null;
          placement_reasons?: Json | null;
          calendar_import_id?: string | null;
          external_uid?: string | null;
          possible_duplicate_of_assignment_id?: string | null;
          assignment_offer_dismissed_at?: string | null;
          external_category?: string | null;
          external_title?: string | null;
          external_starts_at?: string | null;
          external_ends_at?: string | null;
          routine_id?: string | null;
          completion_method?: "focus" | "manual" | "adhoc" | null;
          originally_ai_placed?: boolean;
          rebalanced_at?: string | null;
          replaced_by_rebalance?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          course_id?: string | null;
          assignment_id?: string | null;
          title?: string;
          tone?: "class" | "study" | "personal" | "routine";
          starts_at?: string;
          ends_at?: string;
          is_ai_placed?: boolean;
          exam_kind?: "midterm" | "final" | null;
          is_locked?: boolean;
          status?: "scheduled" | "completed" | "incomplete";
          estimated_minutes?: number | null;
          actual_minutes?: number | null;
          perceived_difficulty?: number | null;
          placement_reasons?: Json | null;
          calendar_import_id?: string | null;
          external_uid?: string | null;
          possible_duplicate_of_assignment_id?: string | null;
          assignment_offer_dismissed_at?: string | null;
          external_category?: string | null;
          external_title?: string | null;
          external_starts_at?: string | null;
          external_ends_at?: string | null;
          routine_id?: string | null;
          completion_method?: "focus" | "manual" | "adhoc" | null;
          originally_ai_placed?: boolean;
          rebalanced_at?: string | null;
          replaced_by_rebalance?: boolean;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "schedule_blocks_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "schedule_blocks_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "schedule_blocks_calendar_import_id_fkey";
            columns: ["calendar_import_id"];
            isOneToOne: false;
            referencedRelation: "calendar_imports";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "schedule_blocks_possible_duplicate_of_assignment_id_fkey";
            columns: ["possible_duplicate_of_assignment_id"];
            isOneToOne: false;
            referencedRelation: "assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "schedule_blocks_routine_id_fkey";
            columns: ["routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id"];
          },
        ];
      };
      recurring_event_exceptions: {
        Row: {
          id: string;
          course_id: string | null;
          routine_id: string | null;
          occurrence_date: string;
          deleted_blocks: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_id?: string | null;
          routine_id?: string | null;
          occurrence_date: string;
          deleted_blocks?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          course_id?: string | null;
          routine_id?: string | null;
          occurrence_date?: string;
          deleted_blocks?: Json;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "recurring_event_exceptions_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "recurring_event_exceptions_routine_id_fkey";
            columns: ["routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id"];
          },
        ];
      };
      routines: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      routine_meetings: {
        Row: {
          id: string;
          routine_id: string;
          weekday: number;
          start_time: string;
          end_time: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          routine_id: string;
          weekday: number;
          start_time: string;
          end_time: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          routine_id?: string;
          weekday?: number;
          start_time?: string;
          end_time?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "routine_meetings_routine_id_fkey";
            columns: ["routine_id"];
            isOneToOne: false;
            referencedRelation: "routines";
            referencedColumns: ["id"];
          },
        ];
      };
      class_checkin_dismissals: {
        Row: {
          id: string;
          user_id: string;
          course_id: string;
          class_ends_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_id: string;
          class_ends_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          course_id?: string;
          class_ends_at?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "class_checkin_dismissals_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      conflict_dismissals: {
        Row: {
          id: string;
          user_id: string;
          study_block_id: string;
          other_block_id: string;
          study_starts_at: string;
          other_starts_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          study_block_id: string;
          other_block_id: string;
          study_starts_at: string;
          other_starts_at: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          study_block_id?: string;
          other_block_id?: string;
          study_starts_at?: string;
          other_starts_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      calendar_feed_tokens: {
        Row: {
          user_id: string;
          token: string;
          created_at: string;
        };
        Insert: {
          user_id?: string;
          token: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          token?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      calendar_import_skipped_events: {
        Row: {
          calendar_import_id: string;
          external_uid: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          calendar_import_id: string;
          external_uid: string;
          user_id?: string;
          created_at?: string;
        };
        Update: {
          calendar_import_id?: string;
          external_uid?: string;
          user_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      google_calendar_exports: {
        Row: {
          user_id: string;
          refresh_token_sealed: string;
          calendar_id: string;
          synced_events: Json;
          google_edited: Json;
          needs_reconnect: boolean;
          last_synced_at: string | null;
          last_error: string | null;
          created_at: string;
        };
        Insert: {
          user_id: string;
          refresh_token_sealed: string;
          calendar_id: string;
          synced_events?: Json;
          google_edited?: Json;
          needs_reconnect?: boolean;
          last_synced_at?: string | null;
          last_error?: string | null;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          refresh_token_sealed?: string;
          calendar_id?: string;
          synced_events?: Json;
          google_edited?: Json;
          needs_reconnect?: boolean;
          last_synced_at?: string | null;
          last_error?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      semesters: {
        Row: {
          id: string;
          user_id: string;
          start_date: string;
          end_date: string;
          is_current: boolean;
          custom_label: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          start_date: string;
          end_date: string;
          is_current?: boolean;
          custom_label?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          start_date?: string;
          end_date?: string;
          is_current?: boolean;
          custom_label?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      course_meetings: {
        Row: {
          id: string;
          course_id: string;
          weekday: number;
          start_time: string;
          end_time: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          course_id: string;
          weekday: number;
          start_time: string;
          end_time: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          course_id?: string;
          weekday?: number;
          start_time?: string;
          end_time?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "course_meetings_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      streak_activity: {
        Row: {
          id: string;
          user_id: string;
          activity_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          activity_date: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          activity_date?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      friendships: {
        Row: {
          id: string;
          user_id: string;
          friend_user_id: string;
          status: "pending" | "accepted";
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          friend_user_id: string;
          status?: "pending" | "accepted";
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          friend_user_id?: string;
          status?: "pending" | "accepted";
          created_at?: string;
        };
        Relationships: [];
      };
      cheers: {
        Row: {
          id: string;
          from_user_id: string;
          to_user_id: string;
          created_at: string;
          reaction: "fire" | "heart" | "tongue" | "like" | "sad";
        };
        Insert: {
          id?: string;
          from_user_id: string;
          to_user_id: string;
          created_at?: string;
          reaction?: "fire" | "heart" | "tongue" | "like" | "sad";
        };
        Update: {
          id?: string;
          from_user_id?: string;
          to_user_id?: string;
          created_at?: string;
          reaction?: "fire" | "heart" | "tongue" | "like" | "sad";
        };
        Relationships: [];
      };
      quick_tasks: {
        Row: {
          id: string;
          user_id: string;
          course_id: string | null;
          category: "course" | "club" | "appointment" | "other";
          title: string;
          due_at: string | null;
          estimated_minutes: number | null;
          prefers_split: boolean;
          source: "voice" | "photo" | "manual";
          raw_input: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          course_id?: string | null;
          category: "course" | "club" | "appointment" | "other";
          title: string;
          due_at?: string | null;
          estimated_minutes?: number | null;
          prefers_split?: boolean;
          source: "voice" | "photo" | "manual";
          raw_input?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          course_id?: string | null;
          category?: "course" | "club" | "appointment" | "other";
          title?: string;
          due_at?: string | null;
          estimated_minutes?: number | null;
          prefers_split?: boolean;
          source?: "voice" | "photo" | "manual";
          raw_input?: string | null;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "quick_tasks_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      user_scheduling_stats: {
        Row: {
          user_id: string;
          duration_correction_factor: number;
          best_completion_weekday: number | null;
          best_completion_hour: number | null;
          sample_size: number;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          duration_correction_factor?: number;
          best_completion_weekday?: number | null;
          best_completion_hour?: number | null;
          sample_size?: number;
          updated_at?: string;
        };
        Update: {
          user_id?: string;
          duration_correction_factor?: number;
          best_completion_weekday?: number | null;
          best_completion_hour?: number | null;
          sample_size?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      fatigue_checkins: {
        Row: {
          id: string;
          user_id: string;
          checkin_date: string;
          fatigue_score: number;
          note: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          checkin_date: string;
          fatigue_score: number;
          note?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          checkin_date?: string;
          fatigue_score?: number;
          note?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          id: string;
          user_id: string;
          actor_user_id: string | null;
          type: "friend_request" | "friend_accepted" | "daily_reminder" | "today_summary" | "focus_start";
          payload: Json | null;
          is_read: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          actor_user_id?: string | null;
          type: "friend_request" | "friend_accepted" | "daily_reminder" | "today_summary" | "focus_start";
          payload?: Json | null;
          is_read?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          actor_user_id?: string | null;
          type?: "friend_request" | "friend_accepted" | "daily_reminder" | "today_summary" | "focus_start";
          payload?: Json | null;
          is_read?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth_key: string;
          created_at: string;
          status_card_enabled: boolean;
          status_card_last: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth_key: string;
          created_at?: string;
          status_card_enabled?: boolean;
          status_card_last?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          endpoint?: string;
          p256dh?: string;
          auth_key?: string;
          created_at?: string;
          status_card_enabled?: boolean;
          status_card_last?: string | null;
        };
        Relationships: [];
      };
      calendar_imports: {
        Row: {
          id: string;
          user_id: string;
          label: string;
          source_url: string | null;
          last_synced_at: string | null;
          auto_sync_enabled: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          label: string;
          source_url?: string | null;
          last_synced_at?: string | null;
          auto_sync_enabled?: boolean;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          label?: string;
          source_url?: string | null;
          last_synced_at?: string | null;
          auto_sync_enabled?: boolean;
          created_at?: string;
        };
        Relationships: [];
      };
      calendar_import_course_mappings: {
        Row: {
          id: string;
          user_id: string;
          external_category: string;
          course_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          external_category: string;
          course_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          external_category?: string;
          course_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_import_course_mappings_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      calendar_import_title_aliases: {
        Row: {
          id: string;
          user_id: string;
          alias: string;
          course_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          alias: string;
          course_id: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          alias?: string;
          course_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "calendar_import_title_aliases_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      feedback: {
        Row: {
          id: string;
          user_id: string;
          message: string;
          page_path: string | null;
          created_at: string;
          is_checked: boolean;
        };
        Insert: {
          id?: string;
          user_id: string;
          message: string;
          page_path?: string | null;
          created_at?: string;
          is_checked?: boolean;
        };
        Update: {
          id?: string;
          user_id?: string;
          message?: string;
          page_path?: string | null;
          created_at?: string;
          is_checked?: boolean;
        };
        Relationships: [];
      };
      app_visits: {
        Row: {
          id: string;
          user_id: string;
          visit_date: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          visit_date: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          visit_date?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      client_errors: {
        Row: {
          id: string;
          user_id: string;
          source: string;
          message: string;
          page: string;
          device: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          source: string;
          message: string;
          page: string;
          device: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          source?: string;
          message?: string;
          page?: string;
          device?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      pilot_events: {
        Row: {
          id: string;
          user_id: string;
          kind: string;
          block_id: string | null;
          detail: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string;
          kind: string;
          block_id?: string | null;
          detail?: Json;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          kind?: string;
          block_id?: string | null;
          detail?: Json;
          created_at?: string;
        };
        Relationships: [];
      };
      focus_start_alerts: {
        Row: {
          id: string;
          user_id: string;
          block_id: string;
          block_starts_at: string;
          sent_at: string;
          acted_at: string | null;
          opened_from_alert: boolean;
          outcome: "pending" | "acted" | "ignored" | "void";
          evaluated_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          block_id: string;
          block_starts_at: string;
          sent_at?: string;
          acted_at?: string | null;
          opened_from_alert?: boolean;
          outcome?: "pending" | "acted" | "ignored" | "void";
          evaluated_at?: string | null;
        };
        Update: {
          id?: string;
          user_id?: string;
          block_id?: string;
          block_starts_at?: string;
          sent_at?: string;
          acted_at?: string | null;
          opened_from_alert?: boolean;
          outcome?: "pending" | "acted" | "ignored" | "void";
          evaluated_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      delete_routine_recurring_schedule: {
        Args: { p_routine_id: string };
        Returns: undefined;
      };
      cancel_recurring_occurrence: {
        Args: { p_course_id: string | null; p_routine_id: string | null; p_occurrence_date: string };
        Returns: Json;
      };
      restore_recurring_occurrence: {
        Args: { p_exception_id: string; p_allow_overlap?: boolean };
        Returns: undefined;
      };
      replace_exam_plan: {
        Args: { expected_blocks: Json; expected_courses: Json; replace_ids: string[]; new_blocks: Json; course_settings: Json };
        Returns: undefined;
      };
      delete_course_recurring_schedule: {
        Args: { p_course_id: string };
        Returns: undefined;
      };
      get_friend_streak_activity: {
        Args: { friend_ids: string[]; since_date: string };
        Returns: { user_id: string; activity_date: string }[];
      };
      get_friend_focus_status: {
        Args: { friend_ids: string[] };
        Returns: { user_id: string; started_at: string }[];
      };
      upsert_user_scheduling_stats: {
        Args: {
          p_duration_correction_factor: number;
          p_best_completion_weekday: number | null;
          p_best_completion_hour: number | null;
          p_sample_size: number;
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
