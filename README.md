<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:0B1F3A,50:065F46,100:B45309&height=220&section=header&text=Netrokona%20Collectorate%20School%20Server&fontSize=42&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Ahsan%20Labib%20Ramin%20%7C%20Full-Stack%20Web%20Developer&descAlignY=58&descSize=16" alt="Netrokona Collectorate School Server"/>

<p align="center"><img src="https://readme-typing-svg.demolab.com?font=Fira+Code&size=20&pause=1000&color=10B981&center=true&vCenter=true&width=760&lines=Premium%20School%20API%20Server;TypeScript%20%2B%20Express%20%2B%20MongoDB;Authentication%20-%20Admissions%20-%20EMS%20-%20Results" alt="Typing introduction"/></p>

<p align="center"><img src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="badge"/> <img src="https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white" alt="badge"/> <img src="https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="badge"/> <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="badge"/> <img src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="badge"/></p>

<p align="center"><a href="https://ncs-collectorate-server.vercel.app"><img src="https://img.shields.io/badge/Live-Demo-10B981?style=for-the-badge" alt="Live Demo"/></a> <a href="https://github.com/ahsanramin/Netrokona-Collectorate-School-Server"><img src="https://img.shields.io/badge/View-Code-0B1F3A?style=for-the-badge&logo=github&logoColor=white" alt="View Code"/></a></p>

---

## 📌 Overview

The **Netrokona Collectorate School Server** is the production backend API powering the [Netrokona Collectorate School website](https://netrokona-collectorate-school.vercel.app) and its Education Management System (EMS). Built as a premium, SaaS-level, single-file TypeScript server, it handles authentication, admissions with tracking IDs, results and merit lists, attendance, routine and syllabus data, gallery uploads, notices, articles, events, achievements, teacher and governing-body profiles, website reviews, and full admin services.

The API is designed for reliability on serverless infrastructure: strict input validation, security headers, rate limiting, request IDs, pagination, image-upload checks, and consistent JSON responses make it safe and predictable for the connected Next.js client.

> **Repository:** [`ahsanramin/Netrokona-Collectorate-School-Server`](https://github.com/ahsanramin/Netrokona-Collectorate-School-Server)  
> **Developer:** Ahsan Labib Ramin — Full-Stack Web Developer from Netrokona, Bangladesh  
> **Status:** Live in production (v8.0.2)

## 🧭 Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Available Scripts](#available-scripts)
- [What I Learned](#what-i-learned)
- [Roadmap](#roadmap)
- [Developer](#developer)
- [Connect With Me](#connect-with-me)
- [License](#license)

---

## ✨ Key Features

| # | Feature | Description |
|---|---------|-------------|
| 1 | 🔐 Authentication | Better Auth based sign-in with Google OAuth support and secure session cookies. |
| 2 | 🎓 Online Admission | Admission events, multi-step applications, tracking IDs, fee/payment status and admit-card eligibility. |
| 3 | 📊 Results & Merit Lists | Result publishing, public result lookup and merit-list generation. |
| 4 | 🗓️ Routine & Syllabus | Class routine and syllabus management with public read APIs. |
| 5 | 👩‍🏫 People Management | Teachers, principal, chairman and governing-body profiles with photos and contact fields. |
| 6 | 🖼️ Gallery & Uploads | Validated image uploads (JPEG/PNG/WebP, size limits, magic-byte checks) with gallery CRUD. |
| 7 | 📰 Content APIs | Notices, articles/blogs, events and achievements with pagination and detail endpoints. |
| 8 | ⭐ Website Reviews | Public review submission with admin approval before anything is shown. |
| 9 | 🛡️ Security Hardening | Helmet headers, CORS allowlist, rate limits on public forms, input allowlists and sanitization. |
| 10 | ⚡ Serverless Ready | Optimized MongoDB connection pooling and caching headers for fast public GET responses on Vercel. |

---

## 🛠️ Tech Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| Language | TypeScript | Type-safe server code |
| Runtime | Node.js | JavaScript runtime |
| Framework | Express.js 4 | REST API routing and middleware |
| Database | MongoDB (native driver) | Flexible document storage |
| Auth | Better Auth | Sessions and Google OAuth |
| Security | Helmet + express-rate-limit | Headers and abuse protection |
| Uploads | Multer | Multipart image handling |
| Deployment | Vercel (Mumbai / bom1) | Serverless hosting close to Bangladesh |

<p align="center"><img src="https://skillicons.dev/icons?i=ts,nodejs,express,mongodb,vercel,git,github" alt="Tech stack icons"/></p>

---

## 📂 Project Structure

```text
Netrokona-Collectorate-School-Server/
├── index.ts          # Complete API server (routes, auth, EMS, uploads)
├── package.json      # Scripts and dependencies
├── tsconfig.json     # TypeScript configuration
├── vercel.json       # Vercel deployment configuration
├── .env.example      # Environment variable template (placeholders only)
├── .gitignore        # Ignored files (real .env is never committed)
└── README.md         # This documentation
```

---

## 🚀 Getting Started

### Prerequisites

- Node.js 18 or newer
- A MongoDB database (for example MongoDB Atlas)
- Environment variables configured from `.env.example`

### Installation

```bash
# 1. Clone the repository
git clone https://github.com/ahsanramin/Netrokona-Collectorate-School-Server.git

# 2. Move into the project folder
cd Netrokona-Collectorate-School-Server

# 3. Install dependencies
npm install

# 4. Create your environment file from the template
cp .env.example .env
# Then fill in your own values inside .env
```

### Run the Project

```bash
# Development (watch mode)
npm run dev

# Production start
npm start

# Type check
npm run typecheck
```

### Environment Variables

Copy `.env.example` to `.env` and provide your own values for the variables listed there (database connection, auth secret, OAuth credentials, client/server URLs and image-upload key).

> ⚠️ **Security note:** Never commit real secret values. Keep real values only in your local `.env` file and in Vercel Environment Variables. The tracked `.env.example` must contain placeholders only.

---

## 📜 Available Scripts

| Script | Command | Purpose |
|--------|---------|---------|
| Dev | `npm run dev` | Run with `tsx watch` for live reload |
| Start | `npm start` | Run the server with `tsx` |
| Typecheck | `npm run typecheck` | Verify TypeScript types with `tsc --noEmit` |
| Build | `npm run build` | Type-check build step for deployment |

---

## 🎓 What I Learned

- Designing a complete REST API surface for a real school website and EMS.
- Securing a public API with validation, allowlists, rate limiting and security headers.
- Handling authentication sessions and OAuth callbacks correctly across domains.
- Optimizing MongoDB usage and response caching for serverless deployment.
- Building admission, result and attendance workflows used by real people.

---

## 🗺️ Roadmap

- [ ] Real payment gateway integration (PayStation / SSLCommerz) with verified webhooks
- [ ] Automated API tests for critical admission and result flows
- [ ] OpenAPI documentation generated from route definitions
- [ ] Background jobs for notifications and report generation

---

## 👨‍💻 Developer

**Ahsan Labib Ramin** is a full-stack web developer from Netrokona, Bangladesh, and a Class 9 student at Netrokona Collectorate School. He completed the Programming Hero Complete Web Development Course (Batch 13) with a Certificate of Completion with Excellence and builds premium websites, web applications, dashboards, management systems and APIs with Next.js, React, Node.js, Express.js and MongoDB.

| Area | Details |
|------|---------|
| 💼 Role | Full-Stack Web Developer |
| 🧰 Core Stack | Next.js · React · TypeScript · Node.js · Express.js · MongoDB |
| 🎨 Design Focus | Premium, responsive, animated UI/UX |
| 📍 Location | Netrokona, Bangladesh |
| 📧 Email | ahsanramin25@gmail.com |

---

## 🌐 Connect With Me

<p align="center">
  <a href="https://github.com/ahsanramin"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>
  <a href="https://www.linkedin.com/in/ahsan-labib-ramin/"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
  <a href="https://www.facebook.com/ahsanramin25/"><img src="https://img.shields.io/badge/Facebook-1877F2?style=for-the-badge&logo=facebook&logoColor=white" alt="Facebook"/></a>
  <a href="https://www.instagram.com/ahsanramin25/"><img src="https://img.shields.io/badge/Instagram-E4405F?style=for-the-badge&logo=instagram&logoColor=white" alt="Instagram"/></a>
  <a href="mailto:ahsanramin25@gmail.com"><img src="https://img.shields.io/badge/Email-D14836?style=for-the-badge&logo=gmail&logoColor=white" alt="Email"/></a>
</p>

---

## 📄 License

This project is shared for learning and portfolio purposes. Please contact the developer before reusing it commercially.

---

<img width="100%" src="https://capsule-render.vercel.app/api?type=waving&color=0:B45309,50:065F46,100:0B1F3A&height=120&section=footer" alt="Footer banner"/>

<p align="center"><b>Crafted with passion by <a href="https://github.com/ahsanramin">Ahsan Labib Ramin</a></b><br/>Full-Stack Web Developer · Netrokona, Bangladesh</p>
