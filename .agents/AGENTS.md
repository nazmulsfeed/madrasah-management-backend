# Repository Structure (2 Git Repos)

This project has **2 separate git repositories** in `D:\madrasah management system\`:

| # | Path | Remote | Purpose |
|---|------|--------|---------|
| 1 | `./client/` | `madrasah-management-front.git` | Frontend (React/Vite) — Full source code (`src/`, `package.json`, etc.) AND `dist/` build output committed |
| 2 | `./server/` | `madrasah-management-backend.git` | Backend (Node.js/Express) — source code committed directly |

> **Note:** Always `cd` into `client/` or `server/` before working with Git.


# Repository Versioning & Commit Message Guidelines

- Whenever creating git commits for **Frontend (`client`)** or **Backend (`server`)**:
  1. Always include the version tag at the beginning of the commit message (e.g., `[v1.5.53] fix: description` or `[v1.0.1] feat: add notice modal`).
  2. **Do NOT use `-beta`** suffix in version tags unless explicitly requested by the user. Use clean semantic versioning: `vX.Y.Z`.
  3. Create a corresponding Git Tag (`git tag -a vX.Y.Z -m "..."`).
  4. Push both the commits and the tags to the remote repository (`git push origin main --tags`).
  5. **Always display previous version and new/latest version** clearly to the user (e.g., `Previous Version: v1.5.52` ➔ `New Version: v1.5.53`).


# Frontend (Client) Git Workflow — MUST FOLLOW

The client repo tracks **all source files, configurations, and the compiled `dist/` build output**. Only `node_modules` and local environment files are ignored.

### What gets committed:
```
src/
public/
dist/
package.json
package-lock.json
vite.config.js
.htaccess
index.html
favicon.png, favicon.svg, icon-192.png, icon-512.png
manifest.json
sw.js
assets/
.gitignore
.agents/
```

### What is NOT committed (ignored by .gitignore):
```
node_modules/
*.log
.DS_Store
Thumbs.db
.vscode/
.idea/
```

### Client Commit Steps (MANDATORY):
```powershell
# 1. Build first to ensure dist/ and root assets are fresh (NEVER skip this!)
cd "d:\madrasah management system\client"
npm run build

# 2. Stage, commit, tag, push (Full project with dist/)
git add -A
git commit -m "[vX.Y.Z] type: description"
git tag -a vX.Y.Z -m "description"
git push origin main --tags
```

> ⚠️ **NEVER commit client without building first!** Always run `npm run build` so `dist/` is updated before committing.


# Backend (Server) Git Workflow

Server commits source code directly. No build step needed.

```powershell
cd "d:\madrasah management system\server"
git add -A
git commit -m "[vX.Y.Z] type: description"
git tag -a vX.Y.Z -m "description"
git push origin main --tags
```


# Production Server Deployment Commands & Auto-Trigger

Whenever code changes are committed and pushed (for either frontend or backend):

### 1. Automatic Auto-Deploy Trigger (MANDATORY ON COMMIT):
- As soon as the user grants permission to commit and the changes are pushed to remote, **automatically trigger deployment by opening the secret deployment webhook URL in the default browser** (on desktop/mobile default browser):
  `https://annurislamicacademy.edu.bd/deploy-k9x2mq7.php`
  Command: `Start-Process "https://annurislamicacademy.edu.bd/deploy-k9x2mq7.php"`
- This allows real-time visibility of deployment progress directly in the user's default browser.

### 2. Manual Commands Saved for Reference:

#### A. Fast / Optimized Command (Sparse-checkout with hidden files preserved — CURRENT DEFAULT):
```bash
cd ~/public_html && git config core.sparseCheckout true && mkdir -p .git/info && echo "dist/*" > .git/info/sparse-checkout && git fetch origin main && git reset --hard origin/main && cp -rf dist/. . && cd ~/backend && git fetch origin main && git reset --hard origin/main && kill -9 $(pgrep -f lsnode)
```
> **Explanation:** This pulls only `dist/*` on the frontend repo, copies everything (including `.htaccess` via `dist/. .`) to `public_html` root, force resets backend, and kills `lsnode` to restart Node.js.

#### B. Full Checkout Command (Original Traditional Command — PREVIOUS COMMAND):
```bash
cd ~/public_html && git fetch origin main && git reset --hard origin/main && cd ~/backend && git fetch origin main && git reset --hard origin/main && kill -9 $(pgrep -f lsnode)
```
> **Explanation:** The original simple command that fetches and hard-resets both public_html and backend directly from origin/main, followed by killing lsnode.

Always provide Command (A) in the final response as a backup for the user to copy-paste into cPanel Terminal if needed.


# Mandatory User Permission Before Commit & Execution

- **NEVER** execute git commits, tags, or push to remote repositories (`client` or `server`) without explicit user permission.
- Always propose and explain the planned changes first, test/verify the work, and **wait for the user's explicit confirmation/permission** before running `git commit`, `git tag`, or `git push`.


# Transparent Step-by-Step Response & Execution Style (Bangla Claude-Style Workflow)

Whenever solving problems, fixing bugs, or implementing features:
- **Language Requirement:** All explanations, step-by-step thinking, plans, progress updates, root-cause analyses, and summaries **MUST BE IN BENGALI (বাংলা)**. Technical terms, file names, code snippets, and terminal commands can remain in English/code format.
1. **Explain Before Acting (ধাপে ধাপে কাজের আগে ব্যাখ্যা):**
   - ফাইল খোঁজার বা পড়ার আগে সংক্ষেপে বলুন কী দেখতে যাচ্ছেন এবং কেন (যেমন: *"এখন আমি `App.jsx` ফাইলটি পরীক্ষা করে দেখছি রাউটটি কোথায় ডিফাইন করা হয়েছে..."*)।
   - যেকোনো ফাইল এডিট করার আগে বলুন কী পরিবর্তন করতে যাচ্ছেন (যেমন: *"এখন আমি প্রিন্ট মার্জিন ওভারফ্লো ঠিক করতে `AdmitCard.css` ফাইলে সিএসএস আপডেট করব..."*)।
2. **Breakdown Plan & Root Cause (মূল কারণ ও কাজের পরিকল্পনা):**
   - কোড পরিবর্তনের আগে স্পষ্টভাবে বাংলাতে তুলে ধরুন:
     - **সমস্যার মূল কারণ (Root Cause):** কেন সমস্যাটি হচ্ছে।
     - **সমাধানের পরিকল্পনা (Fix / Plan):** কী কী পরিবর্তন আনা হবে।
3. **Structured Final Status (কাঠামোগত চূড়ান্ত রিপোর্ট):**
   - কাজ বা বিল্ড শেষ হলে বাংলায় একটি পরিচ্ছন্ন সামারি দিন:
     - **মূল কারণ (Root Cause):** ...
     - **কী সমাধান করা হলো (Fix Applied):** ...
     - **বিল্ড ও যাচাইকরণ স্ট্যাটাস (Build / Verification Status):** ...
     - ব্যবহারকারীর কাছে Git Commit ও Push এর জন্য অনুমতি চাওয়া।





# Print Margin & System Print Dialog Standard (Zero-Margin Isolated Print)

Whenever fixing print margin issues, unwanted browser date/URL headers & footers, or **Print using system dialog (`Ctrl+Shift+P`)** auto-margin overrides on any page (`SeatPlanGenerator`, `AdmitCardGenerator`, Routine, Marksheet, Receipts, etc.):

1. **Avoid direct `window.print()` on the main React page:**
   - Main app pages inherit `client/src/index.css`'s global `@page { margin: 6mm 10mm; size: A4 auto; }`, which forces browser default margins and browser date/URL headers & footers, and overrides Chrome's preview dropdown inside the System Print Dialog.
2. **Use an Isolated Hidden `<iframe>` (or Clean Popup) Print Document:**
   - Render a clean standalone HTML document containing only the target print container + its `<style>` (do NOT include `index.css`).
   - Attach `iframe.onload` + `setTimeout` fallback with a `printed` guard so printing never misses.
3. **Top-Level `@page { margin: 0mm; }` + Safe Internal Sheet Padding:**
   - Place `@page { size: A4 portrait; margin: 0mm; }` (or `landscape`) at the **top level** of the isolated document `<style>` (NOT nested inside `@media print`).
   - `margin: 0mm;` automatically suppresses browser date/URL headers & footers and ensures both **Margins: Default** and **Print using system dialog** use zero CSS margin.
   - Control page margins via internal padding on the A4 sheet container (e.g., `padding: 4.5mm` or `5mm`, `box-sizing: border-box`, `height: 295mm` for portrait / `208mm` for landscape) so content always fits cleanly on 1 A4 page even on physical printers.

## কাজ শেষে কমিট বাটন (Commit Button Rule)

- প্রতিটি কাজ শেষ হলে ফাইনাল রিপোর্টের শেষে অবশ্যই একটি **কমিট বাটন / অপশন** দিতে হবে, যার লেখা হবে: **"কাজগুলো জাস্ট কমিট করো বোঝার সুবিধার্থে"** (প্রয়োজনে সাথে পরের কাজের নাম যোগ করা যাবে)।
- ব্যবহারকারী ওই বাটনে ক্লিক করলে বা একই কথা লিখলে সেটাই ওই কাজের জন্য **commit + annotated tag + push --tags + production deploy**-এর স্পষ্ট অনুমতি হিসেবে গণ্য হবে।
- প্রতিটি কাজের কমিট আলাদা রাখতে হবে, যাতে কোন কমিটে কোন কাজ গেছে তা বোঝা সহজ হয়।
- বাটন না পাওয়া পর্যন্ত / অনুমতি ছাড়া কোনো commit, tag বা push করা যাবে না।
