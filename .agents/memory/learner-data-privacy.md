---
name: Learner data privacy
description: The required account boundary for private learner conversations and progress.
---

Each learner must only access their own saved conversations and practice progress. Making the practice site public to a class does not make private learner records shared.

**Why:** The user explicitly asked that learners only see their own saved chats.

**How to apply:** Enforce account ownership in server queries and Supabase row-level security, and verify the boundary with separate learner accounts.
