# Database intelligence audit (read-only)

Scope: Laravel backend `F:\xampp\htdocs\next_lms_erp` (code and migrations only, no DB connection). Labels: VERIFIED = file/function read; ASSUMPTION = inferred, needs a live-DB check. Backend path abbreviated as `BE/`.

Limits: ~1,286 migration files, ~835 distinct `Schema::create` tables. Many legacy tables (2023_03_05_115658_* dump) are the baseline; later changes are spread across migrations, so live schema may differ. Sampling was targeted, not exhaustive.

## 1. Schema overview by domain

Approx. table counts by prefix from `Schema::create` (VERIFIED, `BE/database/migrations`): lms_* 81, pal_* 78, ai_* 44, fees_* 37, alumni_* 36, tblstudent* 28, result_* 26, talent_* 23, inventory_* 18, hrms_* 14, platform_* 12, transport_* 10, hostel_* 7, plus hpbrain_* (Enterprise Brain).

| Domain | Key tables | Key relationships |
|---|---|---|
| Student core | `tblstudent`, `tblstudent_enrollment`, `tblstudent_document`, `tblstudent_siblings`, `tblstudent_bank_detail` | enrollment(student_id, syear, standard_id, section_id, grade_id) -> tblstudent; unique (syear, student_id, term_id, sub_institute_id) |
| Fees | `fees_collect`, `fees_breackoff`, `fees_title`, `fees_payment`, `fees_refund`, `fees_cancel`, `fees_other_*`, `fees_concession_grants`, gateway tables (`fees_axis`, `fees_icici`, `fees_razorpay`, `fees_hdffc`, `fees_aggre_pay`) | fees_collect.student_id -> tblstudent; breakoff defines per-standard/month amount |
| Attendance | `attendance_student`, `student_capture_attendance`, `result_student_attendance_master`, `hrms_attendances` | attendance_student(student_id, attendance_date, attendance_code) |
| Exams/results | `result_create_exam`, `result_marks`, `result_exam_master`, `result_co_scholastic_*`, `result_activity_*` | result_marks(student_id, exam_id) |
| LMS/PAL | `lms_*`, `pal_*` | concept/chapter/content graph |
| AI | `ai_api_keys`, `ai_usage_events`, `ai_interaction_logs`, ai agent/conversation/generation tables | per-tenant by sub_institute_id |
| HR/Payroll, Inventory, Transport, Hostel, Alumni, Talent | see prefixes | |

Tenant convention (VERIFIED): the tenant column is `sub_institute_id` (not `institute_id`), e.g. `create_tblstudent_table.php` (indexed as FK_tblstudent_school_setup), `create_fees_collect_table.php`, `create_attendance_student_table.php`. The Brain tables use `tenant_id` (VERIFIED, `2026_09_03_008800_brain_backfill_missing_indexes.php` header). Type is inconsistent across tables (bigInteger vs integer vs string) - see section 6.

## 2. Missing / weak indexes

1. VERIFIED `create_fees_collect_table.php`: only `student_id` and a redundant `index(['id'])` (id is already the PK). No index on `sub_institute_id`, `syear`, `term_id`, `receiptdate`. Defaulter, collection and daily-receipt reports filter on these. Recommend composite (sub_institute_id, syear, student_id) and (sub_institute_id, receiptdate).
2. VERIFIED `create_attendance_student_table.php`: indexes on `student_id` and `attendance_date` separately; none on `sub_institute_id`, `syear`, `standard_id/section_id`. Class-day queries need (sub_institute_id, attendance_date, standard_id, section_id) and (student_id, attendance_date).
3. VERIFIED `create_result_marks_table.php`: no index at all besides PK; `student_id`, `exam_id`, `sub_institute_id` all unindexed. `sub_institute_id` is `string` here.
4. VERIFIED `create_tblstudent_table.php`: indexes only on `user_profile_id` and `sub_institute_id`. No index on `enrollment_no`, `admission_id`, `mobile`, `status` (search screens). ASSUMPTION: later migrations may add some; not found in the sampled set.
5. VERIFIED `create_fees_payment_table.php`: no index on `student_id` (a string), `sub_institute_id`, or any gateway order id, though callbacks look up by order id (see `online_fees/confirmOnlineFeesController.php`, ASSUMPTION on query shape).
6. VERIFIED `create_fees_receipt_table.php`: upper-case columns, no indexes.
7. VERIFIED `create_ai_usage_events_table.php`: good composite indexes (sub_institute_id, created_at), (product, created_at). `create_ai_interaction_logs_table.php` indexes every column singly (over-indexing, write cost, no composites).
8. VERIFIED history of broken indexes: `2026_09_03_008800_brain_backfill_missing_indexes.php` documents that `DB::unprepaired(...)` (typo) caused 20 CREATE INDEX statements to throw in thirteen migrations; it re-asserts 227 indexes. Any non-Brain migration with the same typo needs checking (ASSUMPTION: not searched).
9. Good: `fees_concession_grants` has (sub_institute_id, status) and (sub_institute_id, student_id) (VERIFIED `2026_11_28_120000_create_fees_concession_grants_table.php`).

## 3. N+1 and inefficient queries

VERIFIED by pattern search (foreach followed directly by a query) in 17 fees controllers and 15 attendance/result/dashboard controllers; individual items below were read:

- `app/Http/Controllers/fees/fees_report/feesStatusController.php` lines ~350 and ~499: `DB::table('fees_title')->where('id',$feeTitleId)->value(...)` inside a loop. Preload fees_title keyed by id once.
- Other loop-with-query hits (VERIFIED pattern, impact ASSUMPTION): `fees/fees_report/feesReportController.php`, `fees/fees_collect/fees_collect_controller.php`, `fees/tblfeesLateController.php`, `fees/online_fees/confirmOnlineFeesController.php`, `student/studentAttendanceController.php`, `front_desk/studentFaceAttendanceController.php`, `api/FaceAttendanceApiController.php`, `result/cbse_result/result_report_controller.php`, `result/result_api/resultAPIController.php`, `dashboardController.php`.
- `fees_collect` uses 12 `title_N` columns plus `fees_html` blob; reports must parse or sum wide rows (VERIFIED schema). Selecting `*` on this table loads the mediumText (ASSUMPTION).
- Dead/duplicate code paths: `result/cbse_result/cbse_1t5_result_controller_OLD.php` and `_OLD2.php` still carry loop queries (VERIFIED existence).
- Positive: `dashboardController.php` (~line 54) already folds per-table SUMs into one parameterised statement and caches (VERIFIED).

## 4. Redundant / duplicate tables

- VERIFIED: two spellings `fees_breackoff` and `fees_breakoff_other` (typo "breackoff" is baked into names, models, controllers: `Models/fees/fees_breackoff`, `Http/Controllers/fees/fees_breackoff`, `update_fees_breackoff`).
- VERIFIED: five per-gateway tables (`fees_axis`, `fees_icici`, `fees_razorpay`, `fees_hdffc`, `fees_aggre_pay`) plus gateway-specific columns repeated in `fees_payment` (hdfc_*, axis_*, aggre_pay_*, icici_*, razorpay_*). Candidate for one `fee_gateway_transactions` table (provider, order_id, status, payload JSON).
- VERIFIED: three attendance stores (`attendance_student`, `student_capture_attendance`, `attendance_json_result`) plus `result_student_attendance_master` (month summary). ASSUMPTION: capture/json are staging for face attendance and may duplicate rows.
- VERIFIED: `app/Models/fees` and `app/Models/fees_new/fees` coexist; `Models/frontdesk` and `Models/front_desk`; `Http/Controllers/front_desk` and `frontdesk`.
- VERIFIED: ai usage tracked in `ai_usage_events`, `ai_interaction_logs`, `ai_daily_used_api` and `hpbrain_ai_usage_events` (header comment in `2026_10_09_160000_create_ai_usage_events_table.php` says it mirrors the Brain table).
- VERIFIED: `tblstudent` carries duplicates of the same concept: `caste`/`cast`/`subcast`, `adharnumber`/`aadhar_document_upload`, `mobile`/`student_mobile`, `student_inactive`/`status`/`enrollment_status`/`inactive_date`.

## 5. Soft deletes, transactions, foreign keys

- Soft deletes: VERIFIED `SoftDeletes` appears in only a handful of models (admissionEnquiryModel, AiSop, Dev*, DocumentMaster, classWorkModel, donationModel; sample). `tblstudent` has no `deleted_at` (VERIFIED schema); it uses `status`/`student_inactive`. `fees_collect` uses `is_deleted` string 'N' with a column comment saying "0/1" (VERIFIED), i.e. inconsistent flag. 111 migrations mention deleted_at/softDeletes in total (VERIFIED count), mostly new tables, e.g. `2026_08_17_130000_add_deleted_at_to_hrms_attendances_and_leave_allocation.php`. CLAUDE.md requires SoftDeletes on student, staff and fee records: gap.
- Transactions: VERIFIED present at `fees/fees_collect/fees_collect_controller.php:772` (DB::transaction) and `fees/fees_cancel/feesRefundController.php:675`, and in `online_fees/public_fee_pay_api_controller.php`. VERIFIED absent (no match) in `fees/other_fees_collect/other_fees_collect_controller.php`, `fees/other_fees_cancel/`, `fees/college_fees_collect/`, `fees/online_fees/confirmOnlineFeesController.php`, `fees/NACH/`. Multi-table fee writes there are non-atomic (impact ASSUMPTION; confirm they write more than one table).
- Foreign keys: VERIFIED `add_foreign_key_into_*` migrations exist (e.g. `2023_06_10_233617_add_foreign_key_into_fees_refund_table.php`) but `tblstudent`, `fees_collect`, `attendance_student`, `result_marks` define no FK constraints in their create migrations. Only ~ a few dozen FK declarations vs 835 tables (count command timed out; ASSUMPTION on exact number).
- Money precision: VERIFIED `fees_collect.amount/fine/fees_discount` are `decimal(10,0)`: paise are lost. `fees_payment.amount` and `student_id`, `syear` are strings.

## 6. Data-quality risks

- VERIFIED: `tblstudent.password` is `string(50)` and `otp` stored in the same table: a password column this short cannot hold a modern hash; check how it is stored (ASSUMPTION: legacy plaintext or short hash). Treat as high priority security review (cross-ref SECURITY_AUDIT).
- VERIFIED: PII (aadhar, bank account, ifsc, dob, parent_bank_details) in plain string columns on `tblstudent`.
- VERIFIED: dates stored as strings (`inactive_date`, `since_when`), numbers as strings (`height`, `weight`, `percentage_scored_in_last_class`), `email` limited to 50 chars, `mobile` as string(50).
- VERIFIED: tenant column type drift: `sub_institute_id` is bigInteger (tblstudent, enrollment), integer (fees_collect, attendance_student, fees_breackoff), string (result_marks). Cross-table joins invite implicit casts and index misses.
- VERIFIED: `syear` is int in most tables but string in `fees_payment`; `student_id` is bigInteger / integer / string across fees_collect, attendance_student, fees_payment.
- VERIFIED: most columns nullable, including tenant id on tblstudent, so orphan rows without a tenant are possible.
- VERIFIED: `fees_collect.cheque_no` is `integer` (cheque numbers with leading zeros lost).

## 7. Historical-data analysis opportunities

- Multi-year fee behaviour: `fees_collect` x `fees_breackoff` x `tblstudent_enrollment` by syear gives per-student demand vs paid timeline (late-payment lag from receiptdate vs due month; `tblfeesLateController` late rules).
- Attendance series per student/day (`attendance_student`) joined to enrollment (standard/section) and `result_student_attendance_master`.
- Exam trajectories: `result_marks` x `result_create_exam` x `result_exam_master` across syear.
- Retention: `tblstudent_enrollment.drop_code`, `lc_number`, `student_inactive`, `inactive_date`, plus `tblstudent_fees_failure`.
- AI cost and adoption: `ai_usage_events` (tenant/product/time) and `ai_interaction_logs`.
- Learning engagement: `lms_*` engagement tables (index migration `2026_09_04_100000_add_lms_engagement_indexes.php`) and `pal_*` mastery tracking (`2026_07_24_120000_add_pal_tracking_columns.php`).
- ASSUMPTION: data volume and years of history per tenant unknown; confirm with row counts before modelling.

## 8. Predictive analytics recommendations (module-wise)

| Use case | Feeding tables | Notes |
|---|---|---|
| Fee defaulter / late-payment risk | `fees_collect`, `fees_breackoff`, `tblstudent_enrollment`, `tblstudent`, `fees_concession_grants`, `tblstudent_fees_failure`, `fees_late_master`, `fees_payment` | Features: days-late history, outstanding ratio, sibling count (`tblstudent_siblings`), payment mode, concession. Add the fees_collect indexes first. |
| Attendance risk / chronic absence | `attendance_student`, `result_student_attendance_master`, `student_capture_attendance`, `tblstudent_enrollment` | Rolling 7/30 day rate, weekday pattern, trend slope. |
| Exam performance forecasting | `result_marks`, `result_create_exam`, `result_exam_master`, `result_co_scholastic_marks_entries`, `result_activity_marks` | Predict next-term per-subject score; flag decline. |
| Dropout / transfer risk | `tblstudent_enrollment` (drop_code, lc_number), `tblstudent`, attendance, fees arrears, `tblstudent_parent_feedback` | Label from drop_code/inactive_date; combine attendance, fees, marks signals. |
| Learning gaps (PAL) | `pal_*`, `lms_*` concept and engagement tables | Mastery prediction, next-best concept. |
| Staff attrition / leave | `hrms_attendances`, `hrms_*` leave tables, payroll tables | ASSUMPTION: payroll table names not verified. |
| Library, transport, hostel demand | `library_*`, `transport_*`, `hostel_*` | Lower priority. |
| AI spend forecasting | `ai_usage_events`, `ai_daily_used_api` | Per-tenant quota and cost planning. |

Prerequisites: stable tenant-scoped feature views, fix type drift (section 6), and add the indexes from section 2 before building feature extraction.

## 9. Priority actions

1. Add composite indexes on `fees_collect`, `attendance_student`, `result_marks`, `tblstudent`, `fees_payment` (section 2).
2. Wrap `other_fees_collect`, `other_fees_cancel`, `college_fees_collect`, `confirmOnlineFeesController` multi-table writes in `DB::transaction`.
3. Review `tblstudent.password`/PII storage.
4. Normalise tenant/student/syear column types; plan FKs after cleanup.
5. Replace loop queries in `feesStatusController` and the other listed controllers with preloaded maps.
6. Introduce SoftDeletes (or a uniform `deleted_at`) on student, staff, fee tables.
