
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "app_settings": {
                  Row: {
                    "key": string,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"attempt_results": {
                  Row: {
                    "accuracy": number,"action_plan": NonNullable<Json>,"attempt_id": string,"attempt_rate": number,"by_chapter": NonNullable<Json>,"by_difficulty": NonNullable<Json>,"by_section": NonNullable<Json>,"by_subject": NonNullable<Json>,"by_topic": NonNullable<Json>,"computed_at": string,"counts": NonNullable<Json>,"flags": NonNullable<Json>,"max_score": number,"negative_marks": number,"percentile": number | null,"rank": number | null,"time_analysis": NonNullable<Json>,"total_score": number
                  }
                  ComputedFields: never
                  Insert: {
                    "accuracy": number,"action_plan"?: NonNullable<Json>,"attempt_id": string,"attempt_rate": number,"by_chapter"?: NonNullable<Json>,"by_difficulty"?: NonNullable<Json>,"by_section"?: NonNullable<Json>,"by_subject"?: NonNullable<Json>,"by_topic"?: NonNullable<Json>,"computed_at"?: string,"counts": NonNullable<Json>,"flags"?: NonNullable<Json>,"max_score": number,"negative_marks"?: number,"percentile"?: number | null,"rank"?: number | null,"time_analysis"?: NonNullable<Json>,"total_score": number
                  }
                  Update: {
                    "accuracy"?: number,"action_plan"?: NonNullable<Json>,"attempt_id"?: string,"attempt_rate"?: number,"by_chapter"?: NonNullable<Json>,"by_difficulty"?: NonNullable<Json>,"by_section"?: NonNullable<Json>,"by_subject"?: NonNullable<Json>,"by_topic"?: NonNullable<Json>,"computed_at"?: string,"counts"?: NonNullable<Json>,"flags"?: NonNullable<Json>,"max_score"?: number,"negative_marks"?: number,"percentile"?: number | null,"rank"?: number | null,"time_analysis"?: NonNullable<Json>,"total_score"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "attempt_results_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: true
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    }
                  ]
                },"attempt_snapshots": {
                  Row: {
                    "attempt_id": string,"responses": NonNullable<Json>,"seq": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id": string,"responses"?: NonNullable<Json>,"seq"?: number,"updated_at"?: string
                  }
                  Update: {
                    "attempt_id"?: string,"responses"?: NonNullable<Json>,"seq"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "attempt_snapshots_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: true
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: number
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"batch_members": {
                  Row: {
                    "batch_id": string,"created_at": string,"member_role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"member_role": string,"user_id": string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"member_role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "batch_members_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "batch_members_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"batches": {
                  Row: {
                    "academic_year": string | null,"created_at": string,"ends_on": string | null,"id": string,"name": string,"starts_on": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "academic_year"?: string | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"name": string,"starts_on"?: string | null
                  }
                  Update: {
                    "academic_year"?: string | null,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"name"?: string,"starts_on"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"chapter_progress": {
                  Row: {
                    "adv_pyqs": boolean,"chapter_id": string,"completed_on": string | null,"concept_problems": boolean,"error_log": boolean,"flagged_weak": boolean,"main_pyqs": boolean,"needs_revision": boolean,"next_revision_on": string | null,"note": string,"revision_count": number,"status": string,"status_updated_at": string | null,"student_id": string,"theory": boolean,"updated_at": string,"weak_attempt_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adv_pyqs"?: boolean,"chapter_id": string,"completed_on"?: string | null,"concept_problems"?: boolean,"error_log"?: boolean,"flagged_weak"?: boolean,"main_pyqs"?: boolean,"needs_revision"?: boolean,"next_revision_on"?: string | null,"note"?: string,"revision_count"?: number,"status"?: string,"status_updated_at"?: string | null,"student_id": string,"theory"?: boolean,"updated_at"?: string,"weak_attempt_id"?: string | null
                  }
                  Update: {
                    "adv_pyqs"?: boolean,"chapter_id"?: string,"completed_on"?: string | null,"concept_problems"?: boolean,"error_log"?: boolean,"flagged_weak"?: boolean,"main_pyqs"?: boolean,"needs_revision"?: boolean,"next_revision_on"?: string | null,"note"?: string,"revision_count"?: number,"status"?: string,"status_updated_at"?: string | null,"student_id"?: string,"theory"?: boolean,"updated_at"?: string,"weak_attempt_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "chapter_progress_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chapter_progress_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chapter_progress_weak_attempt_id_fkey"
      columns: ["weak_attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    }
                  ]
                },"chapters": {
                  Row: {
                    "aliases": (string)[],"class_level": string | null,"code": string | null,"id": string,"name": string,"planned_hours": number | null,"priority": string | null,"sort_order": number,"subject_id": string,"weightage": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "aliases"?: (string)[],"class_level"?: string | null,"code"?: string | null,"id"?: string,"name": string,"planned_hours"?: number | null,"priority"?: string | null,"sort_order"?: number,"subject_id": string,"weightage"?: string | null
                  }
                  Update: {
                    "aliases"?: (string)[],"class_level"?: string | null,"code"?: string | null,"id"?: string,"name"?: string,"planned_hours"?: number | null,"priority"?: string | null,"sort_order"?: number,"subject_id"?: string,"weightage"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "chapters_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    }
                  ]
                },"daily_activity": {
                  Row: {
                    "active_seconds": number,"day": string,"first_seen_at": string,"last_seen_at": string,"logins": number,"student_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_seconds"?: number,"day": string,"first_seen_at"?: string,"last_seen_at"?: string,"logins"?: number,"student_id": string
                  }
                  Update: {
                    "active_seconds"?: number,"day"?: string,"first_seen_at"?: string,"last_seen_at"?: string,"logins"?: number,"student_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "daily_activity_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"exam_patterns": {
                  Row: {
                    "created_at": string,"exam_family": string,"id": string,"is_preset": boolean,"marking_scheme": NonNullable<Json>,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"exam_family": string,"id"?: string,"is_preset"?: boolean,"marking_scheme": NonNullable<Json>,"name": string
                  }
                  Update: {
                    "created_at"?: string,"exam_family"?: string,"id"?: string,"is_preset"?: boolean,"marking_scheme"?: NonNullable<Json>,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"extra_time_grants": {
                  Row: {
                    "attempt_id": string,"created_at": string,"granted_by": string | null,"id": string,"minutes": number,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id": string,"created_at"?: string,"granted_by"?: string | null,"id"?: string,"minutes": number,"reason": string
                  }
                  Update: {
                    "attempt_id"?: string,"created_at"?: string,"granted_by"?: string | null,"id"?: string,"minutes"?: number,"reason"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "extra_time_grants_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "extra_time_grants_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"import_jobs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"errors": NonNullable<Json>,"file_name": string | null,"id": string,"kind": string,"ok_rows": number,"status": string,"total_rows": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"errors"?: NonNullable<Json>,"file_name"?: string | null,"id"?: string,"kind": string,"ok_rows"?: number,"status"?: string,"total_rows"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"errors"?: NonNullable<Json>,"file_name"?: string | null,"id"?: string,"kind"?: string,"ok_rows"?: number,"status"?: string,"total_rows"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_jobs_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"library_items": {
                  Row: {
                    "batch_id": string | null,"category": string,"created_at": string,"description": string,"file_path": string | null,"first_seen_at": string | null,"id": string,"mime_type": string | null,"size_bytes": number | null,"title": string,"uploaded_by": string | null,"url": string | null,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"category": string,"created_at"?: string,"description"?: string,"file_path"?: string | null,"first_seen_at"?: string | null,"id"?: string,"mime_type"?: string | null,"size_bytes"?: number | null,"title": string,"uploaded_by"?: string | null,"url"?: string | null,"visibility"?: string
                  }
                  Update: {
                    "batch_id"?: string | null,"category"?: string,"created_at"?: string,"description"?: string,"file_path"?: string | null,"first_seen_at"?: string | null,"id"?: string,"mime_type"?: string | null,"size_bytes"?: number | null,"title"?: string,"uploaded_by"?: string | null,"url"?: string | null,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "library_items_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "library_items_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"mistake_notes": {
                  Row: {
                    "attempt_id": string | null,"created_at": string,"id": string,"mistake_type": string | null,"note": string,"question_id": string,"resolved": boolean,"revisit_on": string | null,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id"?: string | null,"created_at"?: string,"id"?: string,"mistake_type"?: string | null,"note"?: string,"question_id": string,"resolved"?: boolean,"revisit_on"?: string | null,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attempt_id"?: string | null,"created_at"?: string,"id"?: string,"mistake_type"?: string | null,"note"?: string,"question_id"?: string,"resolved"?: boolean,"revisit_on"?: string | null,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mistake_notes_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mistake_notes_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mistake_notes_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string,"created_at": string,"dedupe_key": string | null,"id": string,"kind": string,"link": string | null,"read_at": string | null,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind": string,"link"?: string | null,"read_at"?: string | null,"title": string,"user_id": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind"?: string,"link"?: string | null,"read_at"?: string | null,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"past_results": {
                  Row: {
                    "code": string,"created_at": string,"details": NonNullable<Json>,"max_marks": number,"name": string,"pattern": string,"score": number,"student_id": string | null,"taken_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"details"?: NonNullable<Json>,"max_marks": number,"name": string,"pattern": string,"score": number,"student_id"?: string | null,"taken_on": string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"details"?: NonNullable<Json>,"max_marks"?: number,"name"?: string,"pattern"?: string,"score"?: number,"student_id"?: string | null,"taken_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "past_results_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "accommodations": NonNullable<Json>,"active_session_id": string | null,"created_at": string,"email": string | null,"full_name": string,"id": string,"is_active": boolean,"must_change_password": boolean,"notification_prefs": NonNullable<Json>,"phone_enc": string | null,"role": string,"roll_no": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accommodations"?: NonNullable<Json>,"active_session_id"?: string | null,"created_at"?: string,"email"?: string | null,"full_name": string,"id": string,"is_active"?: boolean,"must_change_password"?: boolean,"notification_prefs"?: NonNullable<Json>,"phone_enc"?: string | null,"role": string,"roll_no"?: string | null
                  }
                  Update: {
                    "accommodations"?: NonNullable<Json>,"active_session_id"?: string | null,"created_at"?: string,"email"?: string | null,"full_name"?: string,"id"?: string,"is_active"?: boolean,"must_change_password"?: boolean,"notification_prefs"?: NonNullable<Json>,"phone_enc"?: string | null,"role"?: string,"roll_no"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_role_fkey"
      columns: ["role"]
isOneToOne: false
      referencedRelation: "roles"
      referencedColumns: ["code"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "created_at": string,"endpoint": string,"id": string,"keys": NonNullable<Json>,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"endpoint": string,"id"?: string,"keys": NonNullable<Json>,"user_agent"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"endpoint"?: string,"id"?: string,"keys"?: NonNullable<Json>,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"question_keys": {
                  Row: {
                    "answer": NonNullable<Json>,"question_id": string,"solution": string | null,"solution_image_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": NonNullable<Json>,"question_id": string,"solution"?: string | null,"solution_image_url"?: string | null
                  }
                  Update: {
                    "answer"?: NonNullable<Json>,"question_id"?: string,"solution"?: string | null,"solution_image_url"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_keys_question_id_fkey"
      columns: ["question_id"]
isOneToOne: true
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"question_tags": {
                  Row: {
                    "question_id": string,"tag": string
                  }
                  ComputedFields: never
                  Insert: {
                    "question_id": string,"tag": string
                  }
                  Update: {
                    "question_id"?: string,"tag"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "question_tags_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"questions": {
                  Row: {
                    "body": string,"chapter_id": string | null,"content_hash": string | null,"created_at": string,"created_by": string | null,"difficulty": string,"id": string,"image_url": string | null,"import_job_id": string | null,"marks": number | null,"negative_marks": number | null,"options": NonNullable<Json>,"paragraph_id": string | null,"pyq_session": string | null,"pyq_year": number | null,"question_type": string,"review_note": string | null,"source": string,"status": string,"subject_id": string,"tag_confidence": number | null,"topic_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"chapter_id"?: string | null,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"difficulty": string,"id"?: string,"image_url"?: string | null,"import_job_id"?: string | null,"marks"?: number | null,"negative_marks"?: number | null,"options"?: NonNullable<Json>,"paragraph_id"?: string | null,"pyq_session"?: string | null,"pyq_year"?: number | null,"question_type": string,"review_note"?: string | null,"source"?: string,"status"?: string,"subject_id": string,"tag_confidence"?: number | null,"topic_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "body"?: string,"chapter_id"?: string | null,"content_hash"?: string | null,"created_at"?: string,"created_by"?: string | null,"difficulty"?: string,"id"?: string,"image_url"?: string | null,"import_job_id"?: string | null,"marks"?: number | null,"negative_marks"?: number | null,"options"?: NonNullable<Json>,"paragraph_id"?: string | null,"pyq_session"?: string | null,"pyq_year"?: number | null,"question_type"?: string,"review_note"?: string | null,"source"?: string,"status"?: string,"subject_id"?: string,"tag_confidence"?: number | null,"topic_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "questions_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_import_job_id_fkey"
      columns: ["import_job_id"]
isOneToOne: false
      referencedRelation: "import_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "questions_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    }
                  ]
                },"quiz_attempts": {
                  Row: {
                    "answers": NonNullable<Json>,"correct": number,"id": string,"quiz_id": string,"results": NonNullable<Json>,"score": number,"started_at": string,"student_id": string | null,"submitted_at": string | null,"total": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"correct"?: number,"id"?: string,"quiz_id": string,"results"?: NonNullable<Json>,"score"?: number,"started_at"?: string,"student_id"?: string | null,"submitted_at"?: string | null,"total"?: number
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"correct"?: number,"id"?: string,"quiz_id"?: string,"results"?: NonNullable<Json>,"score"?: number,"started_at"?: string,"student_id"?: string | null,"submitted_at"?: string | null,"total"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "quiz_attempts_quiz_id_fkey"
      columns: ["quiz_id"]
isOneToOne: false
      referencedRelation: "quizzes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "quiz_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"quizzes": {
                  Row: {
                    "chapter_ids": (string)[],"created_at": string,"id": string,"kind": string,"questions": NonNullable<Json>,"quiz_date": string | null,"source": string,"student_id": string | null,"title": string,"topics": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_ids"?: (string)[],"created_at"?: string,"id"?: string,"kind": string,"questions": NonNullable<Json>,"quiz_date"?: string | null,"source": string,"student_id"?: string | null,"title": string,"topics"?: string
                  }
                  Update: {
                    "chapter_ids"?: (string)[],"created_at"?: string,"id"?: string,"kind"?: string,"questions"?: NonNullable<Json>,"quiz_date"?: string | null,"source"?: string,"student_id"?: string | null,"title"?: string,"topics"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "quizzes_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "count": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "count"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"resources": {
                  Row: {
                    "batch_id": string | null,"chapter_id": string | null,"created_at": string,"id": string,"pinned": boolean,"source": string,"title": string,"uploaded_by": string | null,"url": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"id"?: string,"pinned"?: boolean,"source"?: string,"title": string,"uploaded_by"?: string | null,"url": string,"visibility"?: string
                  }
                  Update: {
                    "batch_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"id"?: string,"pinned"?: boolean,"source"?: string,"title"?: string,"uploaded_by"?: string | null,"url"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resources_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resources_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "resources_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"responses": {
                  Row: {
                    "answer": Json | null,"attempt_id": string,"first_seen_order": number | null,"marks_awarded": number | null,"mistake_type": string | null,"outcome": string | null,"question_id": string,"status": string,"time_spent_seconds": number,"updated_at": string,"visit_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: Json | null,"attempt_id": string,"first_seen_order"?: number | null,"marks_awarded"?: number | null,"mistake_type"?: string | null,"outcome"?: string | null,"question_id": string,"status"?: string,"time_spent_seconds"?: number,"updated_at"?: string,"visit_count"?: number
                  }
                  Update: {
                    "answer"?: Json | null,"attempt_id"?: string,"first_seen_order"?: number | null,"marks_awarded"?: number | null,"mistake_type"?: string | null,"outcome"?: string | null,"question_id"?: string,"status"?: string,"time_spent_seconds"?: number,"updated_at"?: string,"visit_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "responses_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "responses_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                },"revision_suggestions": {
                  Row: {
                    "attempt_id": string | null,"buffer_slot_id": string | null,"chapter_id": string | null,"created_at": string,"created_slot_id": string | null,"id": string,"proposed_date": string,"proposed_end": string,"proposed_start": string,"reason": string,"status": string,"student_id": string,"title": string,"topic_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id"?: string | null,"buffer_slot_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"created_slot_id"?: string | null,"id"?: string,"proposed_date": string,"proposed_end": string,"proposed_start": string,"reason"?: string,"status"?: string,"student_id": string,"title": string,"topic_id"?: string | null
                  }
                  Update: {
                    "attempt_id"?: string | null,"buffer_slot_id"?: string | null,"chapter_id"?: string | null,"created_at"?: string,"created_slot_id"?: string | null,"id"?: string,"proposed_date"?: string,"proposed_end"?: string,"proposed_start"?: string,"reason"?: string,"status"?: string,"student_id"?: string,"title"?: string,"topic_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "revision_suggestions_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_suggestions_buffer_slot_id_fkey"
      columns: ["buffer_slot_id"]
isOneToOne: false
      referencedRelation: "timetable_slots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_suggestions_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_suggestions_created_slot_id_fkey"
      columns: ["created_slot_id"]
isOneToOne: false
      referencedRelation: "timetable_slots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_suggestions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "revision_suggestions_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    }
                  ]
                },"roles": {
                  Row: {
                    "code": string,"label": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"label": string
                  }
                  Update: {
                    "code"?: string,"label"?: string
                  }
                  Relationships: [
                    
                  ]
                },"study_sessions": {
                  Row: {
                    "chapter_id": string | null,"ended_at": string | null,"id": string,"minutes": number | null,"note": string,"source": string,"started_at": string,"student_id": string | null,"subject": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id"?: string | null,"ended_at"?: string | null,"id"?: string,"minutes"?: number | null,"note"?: string,"source"?: string,"started_at": string,"student_id"?: string | null,"subject"?: string | null
                  }
                  Update: {
                    "chapter_id"?: string | null,"ended_at"?: string | null,"id"?: string,"minutes"?: number | null,"note"?: string,"source"?: string,"started_at"?: string,"student_id"?: string | null,"subject"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_sessions_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_sessions_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"subjects": {
                  Row: {
                    "code": string,"id": string,"name": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"id"?: string,"name": string,"sort_order"?: number
                  }
                  Update: {
                    "code"?: string,"id"?: string,"name"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"syllabus_progress": {
                  Row: {
                    "completed_on": string | null,"flagged_weak": boolean,"next_revision_on": string | null,"revision_count": number,"status": string,"student_id": string,"topic_id": string,"updated_at": string,"weak_attempt_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_on"?: string | null,"flagged_weak"?: boolean,"next_revision_on"?: string | null,"revision_count"?: number,"status"?: string,"student_id": string,"topic_id": string,"updated_at"?: string,"weak_attempt_id"?: string | null
                  }
                  Update: {
                    "completed_on"?: string | null,"flagged_weak"?: boolean,"next_revision_on"?: string | null,"revision_count"?: number,"status"?: string,"student_id"?: string,"topic_id"?: string,"updated_at"?: string,"weak_attempt_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "syllabus_progress_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "syllabus_progress_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "syllabus_progress_weak_attempt_id_fkey"
      columns: ["weak_attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    }
                  ]
                },"test_attempts": {
                  Row: {
                    "device_type": string | null,"ends_at": string,"id": string,"last_synced_at": string,"session_id": string | null,"shuffle_seed": number,"started_at": string,"status": string,"student_id": string,"submit_reason": string | null,"submitted_at": string | null,"test_id": string,"user_agent": string | null,"violation_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "device_type"?: string | null,"ends_at": string,"id"?: string,"last_synced_at"?: string,"session_id"?: string | null,"shuffle_seed": number,"started_at"?: string,"status"?: string,"student_id": string,"submit_reason"?: string | null,"submitted_at"?: string | null,"test_id": string,"user_agent"?: string | null,"violation_count"?: number
                  }
                  Update: {
                    "device_type"?: string | null,"ends_at"?: string,"id"?: string,"last_synced_at"?: string,"session_id"?: string | null,"shuffle_seed"?: number,"started_at"?: string,"status"?: string,"student_id"?: string,"submit_reason"?: string | null,"submitted_at"?: string | null,"test_id"?: string,"user_agent"?: string | null,"violation_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_attempts_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_attempts_test_id_fkey"
      columns: ["test_id"]
isOneToOne: false
      referencedRelation: "tests"
      referencedColumns: ["id"]
    }
                  ]
                },"test_batches": {
                  Row: {
                    "batch_id": string,"test_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"test_id": string
                  }
                  Update: {
                    "batch_id"?: string,"test_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_batches_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_batches_test_id_fkey"
      columns: ["test_id"]
isOneToOne: false
      referencedRelation: "tests"
      referencedColumns: ["id"]
    }
                  ]
                },"test_questions": {
                  Row: {
                    "marks_override": number | null,"negative_override": number | null,"position": number,"question_id": string,"section_id": string,"test_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "marks_override"?: number | null,"negative_override"?: number | null,"position": number,"question_id": string,"section_id": string,"test_id": string
                  }
                  Update: {
                    "marks_override"?: number | null,"negative_override"?: number | null,"position"?: number,"question_id"?: string,"section_id"?: string,"test_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_questions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_questions_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "test_sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_questions_test_id_fkey"
      columns: ["test_id"]
isOneToOne: false
      referencedRelation: "tests"
      referencedColumns: ["id"]
    }
                  ]
                },"test_scope": {
                  Row: {
                    "chapter_id": string,"is_new": boolean,"weekend": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id": string,"is_new"?: boolean,"weekend": string
                  }
                  Update: {
                    "chapter_id"?: string,"is_new"?: boolean,"weekend"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_scope_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    }
                  ]
                },"test_sections": {
                  Row: {
                    "id": string,"lock_after_submit": boolean,"question_type": string,"section_key": string,"sort_order": number,"subject_id": string | null,"test_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"lock_after_submit"?: boolean,"question_type": string,"section_key": string,"sort_order"?: number,"subject_id"?: string | null,"test_id": string,"title": string
                  }
                  Update: {
                    "id"?: string,"lock_after_submit"?: boolean,"question_type"?: string,"section_key"?: string,"sort_order"?: number,"subject_id"?: string | null,"test_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "test_sections_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "test_sections_test_id_fkey"
      columns: ["test_id"]
isOneToOne: false
      referencedRelation: "tests"
      referencedColumns: ["id"]
    }
                  ]
                },"tests": {
                  Row: {
                    "allowed_devices": string,"closes_at": string | null,"code": string | null,"created_at": string,"created_by": string | null,"difficulty_mix": Json | null,"duration_minutes": number,"id": string,"instructions": string | null,"late_entry_minutes": number,"level": number | null,"marking_scheme": NonNullable<Json>,"max_violations": number,"paper_json": Json | null,"pattern_id": string | null,"require_seb": boolean,"result_release": string,"results_released_at": string | null,"seb_browser_exam_key": string | null,"seb_config_key": string | null,"shuffle_options": boolean,"shuffle_questions": boolean,"starts_at": string,"status": string,"syllabus_coverage": NonNullable<Json>,"syllabus_note": string | null,"target_score": number | null,"test_kind": string,"timing_mode": string,"title": string,"updated_at": string,"webcam_checks": boolean,"weekend": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allowed_devices"?: string,"closes_at"?: string | null,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"difficulty_mix"?: Json | null,"duration_minutes": number,"id"?: string,"instructions"?: string | null,"late_entry_minutes"?: number,"level"?: number | null,"marking_scheme": NonNullable<Json>,"max_violations"?: number,"paper_json"?: Json | null,"pattern_id"?: string | null,"require_seb"?: boolean,"result_release"?: string,"results_released_at"?: string | null,"seb_browser_exam_key"?: string | null,"seb_config_key"?: string | null,"shuffle_options"?: boolean,"shuffle_questions"?: boolean,"starts_at": string,"status"?: string,"syllabus_coverage"?: NonNullable<Json>,"syllabus_note"?: string | null,"target_score"?: number | null,"test_kind"?: string,"timing_mode"?: string,"title": string,"updated_at"?: string,"webcam_checks"?: boolean,"weekend"?: string | null
                  }
                  Update: {
                    "allowed_devices"?: string,"closes_at"?: string | null,"code"?: string | null,"created_at"?: string,"created_by"?: string | null,"difficulty_mix"?: Json | null,"duration_minutes"?: number,"id"?: string,"instructions"?: string | null,"late_entry_minutes"?: number,"level"?: number | null,"marking_scheme"?: NonNullable<Json>,"max_violations"?: number,"paper_json"?: Json | null,"pattern_id"?: string | null,"require_seb"?: boolean,"result_release"?: string,"results_released_at"?: string | null,"seb_browser_exam_key"?: string | null,"seb_config_key"?: string | null,"shuffle_options"?: boolean,"shuffle_questions"?: boolean,"starts_at"?: string,"status"?: string,"syllabus_coverage"?: NonNullable<Json>,"syllabus_note"?: string | null,"target_score"?: number | null,"test_kind"?: string,"timing_mode"?: string,"title"?: string,"updated_at"?: string,"webcam_checks"?: boolean,"weekend"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tests_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tests_pattern_id_fkey"
      columns: ["pattern_id"]
isOneToOne: false
      referencedRelation: "exam_patterns"
      referencedColumns: ["id"]
    }
                  ]
                },"timetable_logs": {
                  Row: {
                    "actual_minutes": number | null,"id": string,"log_date": string,"note": string,"slot_id": string,"status": string,"student_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_minutes"?: number | null,"id"?: string,"log_date": string,"note"?: string,"slot_id": string,"status": string,"student_id": string,"updated_at"?: string
                  }
                  Update: {
                    "actual_minutes"?: number | null,"id"?: string,"log_date"?: string,"note"?: string,"slot_id"?: string,"status"?: string,"student_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "timetable_logs_slot_id_fkey"
      columns: ["slot_id"]
isOneToOne: false
      referencedRelation: "timetable_slots"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_logs_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"timetable_slots": {
                  Row: {
                    "activity": string,"chapter_id": string | null,"created_at": string,"details": string,"ends_at": string,"id": string,"notes": string,"owner_id": string | null,"slot_date": string | null,"starts_at": string,"subject_id": string | null,"target": string,"template_id": string | null,"title": string,"topic_id": string | null,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "activity": string,"chapter_id"?: string | null,"created_at"?: string,"details"?: string,"ends_at": string,"id"?: string,"notes"?: string,"owner_id"?: string | null,"slot_date"?: string | null,"starts_at": string,"subject_id"?: string | null,"target"?: string,"template_id"?: string | null,"title"?: string,"topic_id"?: string | null,"weekday"?: number | null
                  }
                  Update: {
                    "activity"?: string,"chapter_id"?: string | null,"created_at"?: string,"details"?: string,"ends_at"?: string,"id"?: string,"notes"?: string,"owner_id"?: string | null,"slot_date"?: string | null,"starts_at"?: string,"subject_id"?: string | null,"target"?: string,"template_id"?: string | null,"title"?: string,"topic_id"?: string | null,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "timetable_slots_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_slots_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_slots_subject_id_fkey"
      columns: ["subject_id"]
isOneToOne: false
      referencedRelation: "subjects"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_slots_template_id_fkey"
      columns: ["template_id"]
isOneToOne: false
      referencedRelation: "timetable_templates"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_slots_topic_id_fkey"
      columns: ["topic_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id"]
    }
                  ]
                },"timetable_templates": {
                  Row: {
                    "batch_id": string,"created_at": string,"created_by": string | null,"id": string,"is_active": boolean,"name": string,"valid_from": string,"valid_to": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name": string,"valid_from": string,"valid_to": string
                  }
                  Update: {
                    "batch_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_active"?: boolean,"name"?: string,"valid_from"?: string,"valid_to"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "timetable_templates_batch_id_fkey"
      columns: ["batch_id"]
isOneToOne: false
      referencedRelation: "batches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "timetable_templates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"topics": {
                  Row: {
                    "chapter_id": string,"id": string,"name": string,"sort_order": number,"weightage": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chapter_id": string,"id"?: string,"name": string,"sort_order"?: number,"weightage"?: string | null
                  }
                  Update: {
                    "chapter_id"?: string,"id"?: string,"name"?: string,"sort_order"?: number,"weightage"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "topics_chapter_id_fkey"
      columns: ["chapter_id"]
isOneToOne: false
      referencedRelation: "chapters"
      referencedColumns: ["id"]
    }
                  ]
                },"violations": {
                  Row: {
                    "attempt_id": string,"id": number,"kind": string,"occurred_at": string,"snapshot_path": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt_id": string,"id"?: number,"kind": string,"occurred_at"?: string,"snapshot_path"?: string | null
                  }
                  Update: {
                    "attempt_id"?: string,"id"?: number,"kind"?: string,"occurred_at"?: string,"snapshot_path"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "violations_attempt_id_fkey"
      columns: ["attempt_id"]
isOneToOne: false
      referencedRelation: "test_attempts"
      referencedColumns: ["id"]
    }
                  ]
                },"webcam_reviews": {
                  Row: {
                    "note": string,"reviewed_at": string,"reviewer_id": string | null,"verdict": string,"violation_id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "note"?: string,"reviewed_at"?: string,"reviewer_id"?: string | null,"verdict": string,"violation_id": number
                  }
                  Update: {
                    "note"?: string,"reviewed_at"?: string,"reviewer_id"?: string | null,"verdict"?: string,"violation_id"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "webcam_reviews_reviewer_id_fkey"
      columns: ["reviewer_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "webcam_reviews_violation_id_fkey"
      columns: ["violation_id"]
isOneToOne: true
      referencedRelation: "violations"
      referencedColumns: ["id"]
    }
                  ]
                },"weekly_reports": {
                  Row: {
                    "content": NonNullable<Json>,"created_at": string,"source": string,"student_id": string,"week_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"created_at"?: string,"source": string,"student_id": string,"week_start": string
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"created_at"?: string,"source"?: string,"student_id"?: string,"week_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "weekly_reports_student_id_fkey"
      columns: ["student_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "question_usage": {
                  Row: {
                    "last_used_at": string | null,"question_id": string,"used_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "test_questions_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "questions"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "attempt_summary":
{ Args: { "p_attempt_id": string }; Returns: Json
                           },
"auth_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"build_paper":
{ Args: { "p_test_id": string }; Returns: Json
                           },
"check_rate_limit":
{ Args: { "p_key": string,"p_max": number,"p_window_seconds": number }; Returns: boolean
                           },
"finalize_attempt":
{ Args: { "p_attempt_id": string,"p_reason": string }; Returns: undefined
                           },
"finalize_expired_attempts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"in_batch":
{ Args: { "p_batch": string }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_parent_of":
{ Args: { "p_student": string }; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"lockdown_violation_count":
{ Args: { "p_attempt": string }; Returns: number
                           },
"results_released":
{ Args: { "p_test_id": string }; Returns: boolean
                           },
"start_attempt":
{ Args: { "p_device"?: Json,"p_session_id": string,"p_test_id": string }; Returns: Json
                           },
"submit_attempt":
{ Args: { "p_attempt_id": string,"p_reason"?: string,"p_responses": Json,"p_seq": number,"p_session_id": string }; Returns: Json
                           },
"sync_attempt":
{ Args: { "p_attempt_id": string,"p_responses": Json,"p_seq": number,"p_session_id": string,"p_violations"?: Json }; Returns: Json
                           },
"teaches_student":
{ Args: { "p_student": string }; Returns: boolean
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
            
          }
        }
} as const
