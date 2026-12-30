export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  role: 'admin' | 'organizer' | 'superadmin' | 'customer';
  organization_id?: string | null;
  organization_name?: string | null;
  avatar_url?: string | null;
  is_active: boolean;
  is_platform_admin?: boolean;
  biometric_consent: boolean;
  created_at: string;
}

export interface EventItem {
  id: string;
  event_code: string;
  name: string;
  description?: string | null;
  location?: string | null;
  category?: string | null;
  cover_image_url?: string | null;
  event_date?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  access_type: 'public' | 'private';
  visibility: 'draft' | 'published' | 'archived';
  is_active: boolean;
  has_passcode?: boolean;
  expires_at?: string | null;
  allow_downloads: boolean;
  allowed_email_domain?: string | null;
  max_searches_per_ip: number;
  retention_days: number;
  biometric_retention_days?: number;
  photo_count: number;
  processed_count: number;
  face_count: number;
  search_count: number;
  qr_token?: string | null;
  qr_active?: boolean | null;
  qr_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PhotographItem {
  id: string;
  event_id: string;
  original_filename: string;
  image_url: string;
  thumbnail_url: string;
  mime_type: string;
  file_size_bytes: number;
  width?: number | null;
  height?: number | null;
  source: string;
  processing_status: 'pending' | 'processing' | 'completed' | 'no_faces' | 'failed';
  processing_error?: string | null;
  face_count: number;
  processing_time_ms?: number | null;
  blur_score?: number | null;
  is_near_duplicate: boolean;
  duplicate_of_photo_id?: string | null;
  quality_warnings?: string[] | null;
  created_at: string;
}

export interface SearchResultItem {
  rank: number;
  photograph_id: string;
  original_filename: string;
  image_url: string;
  thumbnail_url: string;
  cosine_similarity: number;
  cosine_distance: number;
  width?: number | null;
  height?: number | null;
  face_count: number;
  detected_face_id?: string | null;
  download_url?: string | null;
}

export interface FaceSearchResponse {
  id: string;
  event_id: string;
  event_name?: string | null;
  status: string;
  model_name?: string | null;
  model_version?: string | null;
  knn_k: number;
  similarity_threshold: number;
  total_candidates: number;
  matched_count: number;
  latency_ms?: number | null;
  error_message?: string | null;
  selfie_deleted: boolean;
  selfie_warnings: string[];
  allow_downloads: boolean;
  created_at: string;
  results: SearchResultItem[];
}

export interface QRInfo {
  event_id: string;
  event_name: string;
  event_code: string;
  token: string;
  event_url: string;
  is_active: boolean;
  scan_count: number;
  qr_image_url: string;
  created_at: string;
}

export interface ModelInfo {
  backend: string;
  model_name: string;
  model_version: string;
  embedding_dim: number;
  note: string;
}
