# LOCKD.IN — Administrator Operations Guide

The **Admin Control Center** (`/admin`) allows non-technical course administrators, department coordinators, and student moderators to manage the entire platform through a user-friendly interface.

---

## 1. Accessing the Admin Console

Navigate to:
```
http://localhost:3000/admin
```
*(or click "Admin Console" from your profile dropdown on the top-right navbar).*

---

## 2. Managing Student Approvals & Roles (`/admin/users`)

- **Approving Students**: When students sign in via Google OAuth, their status defaults to `pending`. In `/admin/users`, click **"Approve"** to unlock course materials and the Battle Arena for that student.
- **Role Elevation**: Click any user's role badge to toggle between `student`, `moderator`, and `admin`.
- **Issuing Activation Codes**: Generate unique activation strings (e.g. `TAPMI-SECTION-B`) so that an entire student cohort can bypass manual approval.

---

## 3. Curriculum & Syllabus Management (`/admin/subjects`)

- **Adding a Subject**: Click **"Add New Subject"** to define name, code (e.g. `BBA106`), semester, and syllabus scope.
- **Managing Topics**: Organize units and topics. Checked topics automatically synchronize with student dashboard completion rings.

---

## 4. The Notes Vault & Material Uploads (`/admin/resources`)

- **Uploading Lecture Notes**: Click **"Upload Material"**, select the subject and unit, and choose the resource type (`notes`, `presentation`, `formula_sheet`, `past_paper`).
- **Distribution Permissions**: Set content access to `Internal TAPMI Student Use Only` or open reference reading.

---

## 5. Gemini AI Question Generator & Bank (`/admin/questions`)

- **Drafting New MCQs**: Select the subject (e.g. Financial Accounting), topic (e.g. Journal Entries), and difficulty level.
- **Grounding in Syllabus Excerpt**: Optionally paste a paragraph from professor slides to strictly eliminate hallucinations.
- **Approving Questions**: Review the generated answer choices and pedagogical rationale, then click **"Approve for Arena"**. Only approved questions are delivered to live student matches.

---

## 6. Real-Time 1v1 Battle Oversight (`/admin/battles`)

- **Live Rooms**: View open waiting lobbies and completed 1v1 matches.
- **Dispute Resolution**: Review authoritative server timestamps and participant submissions for disputed matches.

---

## 7. Broadcast Notices (`/admin/content`)

- **Publishing Notices**: Create campus notices with `normal`, `important`, or `urgent` priorities.
- **Examination Deadlines**: Set examination countdown timers that display dynamically on student home screens.

