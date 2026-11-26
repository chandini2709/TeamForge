# TeamForge – Student Project Collaboration Platform

A MERN-stack FSD-2 project starter with authentication, projects, team members,
tasks/Kanban, milestones, comments, file uploads, activity logs and progress reports.

## Requirements
- Node.js 18+
- MongoDB Community Server running locally OR a MongoDB Atlas connection string

## 1. Backend setup
```bash
cd backend
npm install
```
Create `backend/.env` from `.env.example`, then set your MongoDB URI and JWT secret.
```bash
npm run dev
```
Backend runs at http://localhost:5000

## 2. Frontend setup (new terminal)
```bash
cd frontend
npm install
npm run dev
```
Open the Vite URL shown in the terminal (usually http://localhost:5173).

## Demo workflow
1. Register an account.
2. Create a project.
3. Open the project and add tasks, milestones, comments and files.
4. Add another registered student's email as a teammate.
5. Move tasks across the Kanban columns and view the progress report.

## Important notes
- File uploads are stored locally in `backend/uploads/`. For deployment, use cloud storage.
- Email invitations and real-time notifications are not included in this first version.
- This is an educational starter. Before production, add rate limiting, stronger validation,
  secure cookie-based authentication, malware scanning for uploads, and deployment secrets.
