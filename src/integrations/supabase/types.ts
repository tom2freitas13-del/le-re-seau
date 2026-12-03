export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      notifications: {
        Row: {
          id: string;
          user_id: string;
          type: 'new_message' | 'new_group_message' | 'new_post' | 'post_liked' | 'post_commented' | 'report_resolved' | 'activity_joined' | 'moderation_decision' | 'moderation_appeal' | 'zone_opened' | 'moderator_application' | 'moderator_answer';
          title: string;
          body: string | null;
          link: string;
          read: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          type: 'new_message' | 'new_group_message' | 'new_post' | 'post_liked' | 'post_commented' | 'report_resolved' | 'activity_joined';
          title: string;
          body?: string | null;
          link: string;
          read?: boolean;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notifications']['Insert']>;
        Relationships: [];
      };
      zones: {
        Row: {
          id: string;
          slug: string;
          name: string;
          status: 'open' | 'waitlist';
          is_default: boolean;
          latitude: number;
          longitude: number;
          default_zoom: number;
          opened_at: string | null;
          salons: string[];
          created_at: string;
        };
        Insert: {
          salons?: string[];
          id?: string;
          slug: string;
          name: string;
          status?: 'open' | 'waitlist';
          is_default?: boolean;
          latitude: number;
          longitude: number;
          default_zoom?: number;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['zones']['Insert']>;
        Relationships: [];
      };
      local_events: {
        Row: {
          id: string;
          zone_id: string;
          title: string;
          description: string | null;
          starts_on: string;
          ends_on: string | null;
          time_text: string | null;
          place: string | null;
          url: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          zone_id: string;
          title: string;
          description?: string | null;
          starts_on: string;
          ends_on?: string | null;
          time_text?: string | null;
          place?: string | null;
          url?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['local_events']['Insert']>;
        Relationships: [];
      };
      email_digest_subscriptions: {
        Row: {
          user_id: string;
          token: string;
          created_at: string;
          last_sent_at: string | null;
        };
        Insert: {
          user_id: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      member_stays: {
        Row: {
          user_id: string;
          stay_from: string;
          stay_to: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          stay_from: string;
          stay_to: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['member_stays']['Insert']>;
        Relationships: [];
      };
      zone_moderators: {
        Row: {
          zone_id: string;
          user_id: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          zone_id: string;
          user_id: string;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['zone_moderators']['Insert']>;
        Relationships: [];
      };
      zone_communes: {
        Row: {
          commune_code: string;
          zone_id: string;
          name: string;
          department_code: string;
          latitude: number;
          longitude: number;
        };
        Insert: {
          commune_code: string;
          zone_id: string;
          name: string;
          department_code: string;
          latitude: number;
          longitude: number;
        };
        Update: Partial<Database['public']['Tables']['zone_communes']['Insert']>;
        Relationships: [];
      };
      moderation_access_log: {
        Row: {
          id: string;
          accessed_by: string;
          scope: 'private_conversation' | 'group_conversation' | 'salon';
          subject_a: string | null;
          subject_b: string | null;
          group_id: string | null;
          salon: string | null;
          report_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          accessed_by: string;
          scope: 'private_conversation' | 'group_conversation' | 'salon';
          subject_a?: string | null;
          subject_b?: string | null;
          group_id?: string | null;
          salon?: string | null;
          report_id?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['moderation_access_log']['Insert']>;
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          user_id: string;
          name: string | null;
          age: number | null;
          age_changed_at: string | null;
          bio: string | null;
          photo_url: string | null;
          status: 'resident' | 'frequent' | 'vacation' | null;
          availability: 'weekend' | 'week' | 'summer' | 'year' | null;
          interests: string[] | null;
          instagram: string | null;
          linkedin: string | null;
          is_admin: boolean;
          is_banned: boolean;
          is_pro: boolean;
          is_owner: boolean;
          last_seen: string | null;
          language: 'fr' | 'en';
          referred_by: string | null;
          referral_count: number;
          city: string | null;
          commune_code: string | null;
          commune_name: string | null;
          department_code: string | null;
          latitude: number | null;
          longitude: number | null;
          search_radius_km: number;
          zone_id: string | null;
          profile_nudge_sent: boolean;
          available_now_until: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name?: string | null;
          age?: number | null;
          bio?: string | null;
          photo_url?: string | null;
          status?: 'resident' | 'frequent' | 'vacation' | null;
          availability?: 'weekend' | 'week' | 'summer' | 'year' | null;
          interests?: string[] | null;
          instagram?: string | null;
          linkedin?: string | null;
          is_admin?: boolean;
          is_banned?: boolean;
          is_pro?: boolean;
          is_owner?: boolean;
          last_seen?: string | null;
          language?: 'fr' | 'en';
          referred_by?: string | null;
          referral_count?: number;
          city?: string | null;
          commune_code?: string | null;
          commune_name?: string | null;
          department_code?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          search_radius_km?: number;
          profile_nudge_sent?: boolean;
          available_now_until?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
        Relationships: [];
      };
      messages: {
        Row: {
          id: string;
          sender_id: string;
          receiver_id: string;
          content: string;
          read: boolean;
          read_at: string | null;
          attachment_url: string | null;
          attachment_type: 'audio' | 'image' | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          sender_id: string;
          receiver_id: string;
          content: string;
          read?: boolean;
          read_at?: string | null;
          attachment_url?: string | null;
          attachment_type?: 'audio' | 'image' | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['messages']['Insert']>;
        Relationships: [];
      };
      chat_groups: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          emoji: string | null;
          created_by: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          emoji?: string | null;
          created_by: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_groups']['Insert']>;
        Relationships: [];
      };
      chat_group_members: {
        Row: {
          id: string;
          group_id: string;
          user_id: string;
          joined_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          user_id: string;
          joined_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_group_members']['Insert']>;
        Relationships: [];
      };
      chat_group_messages: {
        Row: {
          id: string;
          group_id: string;
          sender_id: string;
          content: string;
          is_system: boolean;
          attachment_url: string | null;
          attachment_type: 'audio' | 'image' | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          sender_id: string;
          content: string;
          is_system?: boolean;
          attachment_url?: string | null;
          attachment_type?: 'audio' | 'image' | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_group_messages']['Insert']>;
        Relationships: [];
      };
      stories: {
        Row: {
          id: string;
          user_id: string;
          image_url: string | null;
          text: string | null;
          background_color: string | null;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          image_url?: string | null;
          text?: string | null;
          background_color?: string | null;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['stories']['Insert']>;
        Relationships: [];
      };
      story_views: {
        Row: {
          id: string;
          story_id: string;
          viewer_id: string;
          viewed_at: string;
        };
        Insert: {
          id?: string;
          story_id: string;
          viewer_id: string;
          viewed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['story_views']['Insert']>;
        Relationships: [];
      };
      chat_group_message_likes: {
        Row: {
          id: string;
          message_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_group_message_likes']['Insert']>;
        Relationships: [];
      };
      chat_group_message_reads: {
        Row: {
          id: string;
          message_id: string;
          viewer_id: string;
          viewed_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          viewer_id: string;
          viewed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['chat_group_message_reads']['Insert']>;
        Relationships: [];
      };
      salon_message_likes: {
        Row: {
          id: string;
          message_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['salon_message_likes']['Insert']>;
        Relationships: [];
      };
      salon_message_reads: {
        Row: {
          id: string;
          message_id: string;
          viewer_id: string;
          viewed_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          viewer_id: string;
          viewed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['salon_message_reads']['Insert']>;
        Relationships: [];
      };
      points_of_interest: {
        Row: {
          commune_code: string | null;
          source: 'manual' | 'ign';
          source_id: string | null;
          id: string;
          name: string;
          category: string;
          description: string;
          description_en: string | null;
          address: string;
          latitude: number;
          longitude: number;
          image_url: string | null;
          website_url: string | null;
          route_waypoints: number[][] | null;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          name: string;
          category: string;
          description: string;
          description_en?: string | null;
          address: string;
          latitude: number;
          longitude: number;
          image_url?: string | null;
          website_url?: string | null;
          route_waypoints?: number[][] | null;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['points_of_interest']['Insert']>;
        Relationships: [];
      };
      poi_reviews: {
        Row: {
          id: string;
          poi_id: string;
          user_id: string;
          rating: number;
          comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          poi_id: string;
          user_id: string;
          rating: number;
          comment?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['poi_reviews']['Insert']>;
        Relationships: [];
      };
      user_reviews: {
        Row: {
          id: string;
          reviewer_id: string;
          reviewed_user_id: string;
          rating: number;
          comment: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          reviewer_id: string;
          reviewed_user_id: string;
          rating: number;
          comment?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['user_reviews']['Insert']>;
        Relationships: [];
      };
      user_points_ledger: {
        Row: {
          id: string;
          user_id: string;
          points: number;
          reason: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          points: number;
          reason: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['user_points_ledger']['Insert']>;
        Relationships: [];
      };
      group_reads: {
        Row: {
          id: string;
          user_id: string;
          group_id: string;
          last_read_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          group_id: string;
          last_read_at?: string;
        };
        Update: Partial<Database['public']['Tables']['group_reads']['Insert']>;
        Relationships: [];
      };
      forum_reads: {
        Row: {
          user_id: string;
          last_read_at: string;
        };
        Insert: {
          user_id: string;
          last_read_at?: string;
        };
        Update: Partial<Database['public']['Tables']['forum_reads']['Insert']>;
        Relationships: [];
      };
      salon_reads: {
        Row: {
          id: string;
          user_id: string;
          salon: string;
          last_read_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          salon: string;
          last_read_at?: string;
        };
        Update: Partial<Database['public']['Tables']['salon_reads']['Insert']>;
        Relationships: [];
      };
      salon_messages: {
        Row: {
          id: string;
          salon: string;
          user_id: string;
          content: string;
          attachment_url: string | null;
          attachment_type: 'audio' | 'image' | null;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          salon: string;
          user_id: string;
          content: string;
          attachment_url?: string | null;
          attachment_type?: 'audio' | 'image' | null;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['salon_messages']['Insert']>;
        Relationships: [];
      };
      forum_posts: {
        Row: {
          id: string;
          author_id: string;
          content: string;
          tag: string | null;
          attachment_url: string | null;
          attachment_type: 'audio' | 'image' | null;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          content: string;
          tag?: string | null;
          attachment_url?: string | null;
          attachment_type?: 'audio' | 'image' | null;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['forum_posts']['Insert']>;
        Relationships: [];
      };
      forum_likes: {
        Row: {
          id: string;
          post_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['forum_likes']['Insert']>;
        Relationships: [];
      };
      forum_comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['forum_comments']['Insert']>;
        Relationships: [];
      };
      feed_posts: {
        Row: {
          id: string;
          author_id: string;
          photo_url: string;
          caption: string | null;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          photo_url: string;
          caption?: string | null;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['feed_posts']['Insert']>;
        Relationships: [];
      };
      feed_likes: {
        Row: {
          id: string;
          post_id: string;
          user_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          user_id: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['feed_likes']['Insert']>;
        Relationships: [];
      };
      feed_comments: {
        Row: {
          id: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          post_id: string;
          author_id: string;
          content: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['feed_comments']['Insert']>;
        Relationships: [];
      };
      job_offers: {
        Row: {
          id: string;
          author_id: string;
          title: string;
          description: string | null;
          location: string | null;
          date: string | null;
          needed_date: string | null;
          pay: string | null;
          category: string | null;
          fulfilled: boolean;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          title: string;
          description?: string | null;
          location?: string | null;
          date?: string | null;
          needed_date?: string | null;
          pay?: string | null;
          category?: string | null;
          fulfilled?: boolean;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['job_offers']['Insert']>;
        Relationships: [];
      };
      job_requests: {
        Row: {
          id: string;
          author_id: string;
          title: string;
          description: string | null;
          availability: string | null;
          category: string | null;
          fulfilled: boolean;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          title: string;
          description?: string | null;
          availability?: string | null;
          category?: string | null;
          fulfilled?: boolean;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['job_requests']['Insert']>;
        Relationships: [];
      };
      activities: {
        Row: {
          id: string;
          author_id: string;
          title: string;
          description: string | null;
          category: string | null;
          location: string | null;
          latitude: number | null;
          longitude: number | null;
          activity_date: string | null;
          activity_time: string | null;
          min_age: number | null;
          max_participants: number | null;
          photo_url: string | null;
          group_id: string | null;
          reminder_sent: boolean;
          created_at: string;
          zone_id: string;
        };
        Insert: {
          id?: string;
          author_id: string;
          title: string;
          description?: string | null;
          category?: string | null;
          location?: string | null;
          latitude?: number | null;
          longitude?: number | null;
          activity_date?: string | null;
          activity_time?: string | null;
          min_age?: number | null;
          max_participants?: number | null;
          photo_url?: string | null;
          group_id?: string | null;
          reminder_sent?: boolean;
          created_at?: string;
          zone_id?: string;
        };
        Update: Partial<Database['public']['Tables']['activities']['Insert']>;
        Relationships: [];
      };
      activity_participants: {
        Row: {
          id: string;
          activity_id: string;
          user_id: string;
          joined_at: string;
        };
        Insert: {
          id?: string;
          activity_id: string;
          user_id: string;
          joined_at?: string;
        };
        Update: Partial<Database['public']['Tables']['activity_participants']['Insert']>;
        Relationships: [];
      };
      reports: {
        Row: {
          id: string;
          reporter_id: string;
          target_type: 'profile' | 'message' | 'group_message' | 'salon_message' | 'forum_post' | 'forum_comment' | 'job_offer' | 'job_request' | 'activity' | 'feed_post' | 'feed_comment';
          target_id: string;
          target_user_id: string | null;
          reason: 'spam' | 'harcelement' | 'contenu_inapproprie' | 'arnaque' | 'faux_profil' | 'autre';
          details: string | null;
          status: 'pending' | 'reviewed' | 'dismissed';
          created_at: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
        };
        Insert: {
          id?: string;
          reporter_id: string;
          target_type: 'profile' | 'message' | 'group_message' | 'salon_message' | 'forum_post' | 'forum_comment' | 'job_offer' | 'job_request' | 'activity' | 'feed_post' | 'feed_comment';
          target_id: string;
          target_user_id?: string | null;
          reason: 'spam' | 'harcelement' | 'contenu_inapproprie' | 'arnaque' | 'faux_profil' | 'autre';
          details?: string | null;
          status?: 'pending' | 'reviewed' | 'dismissed';
          created_at?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
        };
        Update: Partial<Database['public']['Tables']['reports']['Insert']>;
        Relationships: [];
      };
      blocked_users: {
        Row: {
          id: string;
          blocker_id: string;
          blocked_id: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          blocker_id: string;
          blocked_id: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['blocked_users']['Insert']>;
        Relationships: [];
      };
      message_reactions: {
        Row: {
          id: string;
          message_id: string;
          user_id: string;
          emoji: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          message_id: string;
          user_id: string;
          emoji: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['message_reactions']['Insert']>;
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          id: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          endpoint: string;
          p256dh: string;
          auth: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['push_subscriptions']['Insert']>;
        Relationships: [];
      };
    };
    Views: {
      site_stats: {
        Row: {
          total_members: number;
          available_today: number;
          total_discussions: number;
          total_services: number;
          total_activities: number;
        };
        Relationships: [];
      };
      user_points_summary: {
        Row: {
          user_id: string;
          total_points: number;
          points_this_week: number;
        };
        Relationships: [];
      };
    };
    Functions: {
      email_exists: {
        Args: { check_email: string };
        Returns: boolean;
      };
      can_message: {
        Args: { receiver: string };
        Returns: boolean;
      };
      is_site_owner: {
        Args: { uid: string };
        Returns: boolean;
      };
      my_zone_status: {
        Args: Record<string, never>;
        Returns: {
          commune_name: string | null; department_code: string | null; zone_name: string | null;
          zone_status: 'open' | 'waitlist' | null; shown_zone_name: string | null; waiting_count: number;
        }[];
      };
      my_zone: {
        Args: Record<string, never>;
        Returns: Database['public']['Tables']['zones']['Row'][];
      };
      effective_zone_id: {
        Args: { uid: string };
        Returns: string;
      };
      admin_zone_overview: {
        Args: Record<string, never>;
        Returns: {
          id: string; slug: string; name: string; status: 'open' | 'waitlist'; is_default: boolean;
          latitude: number; longitude: number; default_zoom: number; commune_count: number; member_count: number;
        }[];
      };
      owner_reported_conversations: {
        Args: Record<string, never>;
        Returns: {
          report_id: string; scope: 'private_conversation' | 'group_conversation';
          reporter_id: string; reporter_name: string | null;
          reported_id: string | null; reported_name: string | null;
          group_id: string | null; group_name: string | null;
          reason: string; details: string | null; reported_at: string;
        }[];
      };
      public_zones: {
        Args: { only_slug?: string };
        Returns: {
          id: string; slug: string; name: string; status: 'open' | 'waitlist'; member_count: number;
          communes: { code: string; name: string; department_code: string; latitude: number; longitude: number; member_count: number; place_count: number }[];
        }[];
      };
      unsubscribe_email_digest: {
        Args: { unsubscribe_token: string };
        Returns: boolean;
      };
      stay_companions: {
        Args: Record<string, never>;
        Returns: { user_id: string; name: string | null; photo_url: string | null; age: number | null }[];
      };
      public_outing: {
        Args: { outing_id: string };
        Returns: {
          title: string; category: string; activity_date: string | null; activity_time: string | null; min_age: number | null;
          zone_name: string; zone_slug: string; participant_count: number; max_participants: number | null;
        }[];
      };
      admin_zone_stats: {
        Args: { zid: string };
        Returns: {
          members: number; new_30d: number; active_7d: number; active_30d: number; older_members: number; older_active_30d: number;
          activities_30d: number; upcoming_activities: number; posts_30d: number;
        }[];
      };
      admin_department_demand: {
        Args: Record<string, never>;
        Returns: { department_code: string; member_count: number; commune_count: number }[];
      };
      apply_as_moderator: {
        Args: { motivation: string };
        Returns: undefined;
      };
      withdraw_moderator_application: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      my_moderator_application: {
        Args: Record<string, never>;
        Returns: {
          id: string; status: 'pending' | 'accepted' | 'declined' | 'withdrawn'; zone_name: string | null; motivation: string;
          answer: string | null; created_at: string; decided_at: string | null;
        }[];
      };
      admin_moderator_applications: {
        Args: Record<string, never>;
        Returns: {
          id: string; user_id: string; user_name: string | null; age: number; commune_name: string | null; department_code: string | null;
          zone_id: string | null; zone_name: string | null; motivation: string; created_at: string; member_since: string; decisions: number;
        }[];
      };
      answer_moderator_application: {
        Args: { application: string; accept: boolean; answer: string; zid?: string };
        Returns: undefined;
      };
      admin_import_places: {
        Args: {
          zid: string;
          places: {
            source_id: string; name: string; category: string; description: string; description_en: string; address: string;
            latitude: number; longitude: number; commune_code: string;
          }[];
        };
        Returns: { added: number; skipped: number }[];
      };
      admin_delete_place: {
        Args: { place: string };
        Returns: undefined;
      };
      moderate_remove: {
        Args: { ttype: string; tid: string; ground: string; explanation: string; report?: string };
        Returns: undefined;
      };
      moderate_suspend: {
        Args: { target: string; ground: string; explanation: string; report?: string };
        Returns: undefined;
      };
      moderate_warn: {
        Args: { target: string; ground: string; explanation: string; report?: string };
        Returns: undefined;
      };
      moderate_restore: {
        Args: { target: string };
        Returns: undefined;
      };
      my_moderation_decisions: {
        Args: Record<string, never>;
        Returns: {
          id: string; kind: 'content_removed' | 'warning' | 'account_suspended'; ground: string; explanation: string;
          content_type: string | null; content_excerpt: string | null; created_at: string; lifted_at: string | null;
          appeal_text: string | null; appealed_at: string | null; appeal_status: 'pending' | 'upheld' | 'overturned' | null;
          appeal_answer: string | null; appeal_answered_at: string | null;
        }[];
      };
      appeal_moderation_decision: {
        Args: { decision: string; message: string };
        Returns: undefined;
      };
      admin_pending_appeals: {
        Args: Record<string, never>;
        Returns: {
          id: string; user_id: string; user_name: string | null; kind: 'content_removed' | 'warning' | 'account_suspended';
          ground: string; explanation: string; content_type: string | null; content_excerpt: string | null; created_at: string;
          appeal_text: string; appealed_at: string; decided_by_name: string | null; can_answer: boolean;
        }[];
      };
      answer_moderation_appeal: {
        Args: { decision: string; overturn: boolean; answer: string };
        Returns: undefined;
      };
      admin_zone_moderators: {
        Args: { zid: string };
        Returns: { user_id: string; name: string | null; photo_url: string | null; is_banned: boolean; created_at: string }[];
      };
      admin_zone_demand: {
        Args: { max_rows?: number };
        Returns: { commune_code: string; commune_name: string; department_code: string; waitlist_zone: string | null; member_count: number }[];
      };
      admin_add_zone_communes: {
        Args: {
          zid: string;
          communes: { code: string; name: string; department_code: string; latitude: number; longitude: number }[];
          move_existing?: boolean;
        };
        Returns: { added: number; moved: number; skipped: number }[];
      };
      zone_weekly_leaderboard: {
        Args: { zid: string };
        Returns: { user_id: string; name: string | null; photo_url: string | null; points_this_week: number; total_points: number }[];
      };
      distance_km: {
        Args: { lat1: number; lon1: number; lat2: number; lon2: number };
        Returns: number;
      };
      log_moderation_access: {
        Args: {
          p_scope: 'private_conversation' | 'group_conversation' | 'salon';
          p_subject_a?: string | null;
          p_subject_b?: string | null;
          p_group_id?: string | null;
          p_salon?: string | null;
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
