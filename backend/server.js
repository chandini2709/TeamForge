import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

dotenv.config();
const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173" }));
app.use(express.json());
app.use("/uploads", express.static(uploadDir));

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  password: { type: String, required: true }
}, { timestamps: true });

const projectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: String,
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  members: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }]
}, { timestamps: true });

const taskSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  title: { type: String, required: true },
  description: String,
  status: { type: String, enum: ["Todo", "In Progress", "Done"], default: "Todo" },
  priority: { type: String, enum: ["Low", "Medium", "High"], default: "Medium" },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  dueDate: Date,
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

const milestoneSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  title: { type: String, required: true },
  dueDate: Date,
  completed: { type: Boolean, default: false }
}, { timestamps: true });

const commentSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  task: { type: mongoose.Schema.Types.ObjectId, ref: "Task" },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  text: { type: String, required: true }
}, { timestamps: true });

const fileSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  originalName: String,
  storedName: String,
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
}, { timestamps: true });

const activitySchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  message: String
}, { timestamps: true });

const User = mongoose.model("User", userSchema);
const Project = mongoose.model("Project", projectSchema);
const Task = mongoose.model("Task", taskSchema);
const Milestone = mongoose.model("Milestone", milestoneSchema);
const Comment = mongoose.model("Comment", commentSchema);
const ProjectFile = mongoose.model("ProjectFile", fileSchema);
const Activity = mongoose.model("Activity", activitySchema);

const tokenFor = user => jwt.sign({ id: user._id }, process.env.JWT_SECRET, { expiresIn: "7d" });
const auth = async (req, res, next) => {
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    if (!token) return res.status(401).json({ message: "Please log in." });
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = await User.findById(decoded.id).select("-password");
    if (!req.user) return res.status(401).json({ message: "User not found." });
    next();
  } catch { res.status(401).json({ message: "Invalid or expired token." }); }
};
const logActivity = (project, user, message) =>
  Activity.create({ project, user, message });
const isMember = async (projectId, userId) =>
  !!(await Project.exists({ _id: projectId, members: userId }));
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get("/api/health", (req, res) => res.json({ status: "TeamForge API is running" }));

app.post("/api/auth/register", handle(async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ message: "Enter name, email and a password of at least 6 characters." });
  if (await User.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ message: "Email already registered." });
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: tokenFor(user), user: { id: user._id, name: user.name, email: user.email } });
}));

app.post("/api/auth/login", handle(async (req, res) => {
  const user = await User.findOne({ email: (req.body.email || "").toLowerCase() });
  if (!user || !(await bcrypt.compare(req.body.password || "", user.password)))
    return res.status(401).json({ message: "Incorrect email or password." });
  res.json({ token: tokenFor(user), user: { id: user._id, name: user.name, email: user.email } });
}));

app.get("/api/users/search", auth, handle(async (req, res) => {
  const q = (req.query.email || "").toLowerCase();
  const users = await User.find({ email: new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), _id: { $ne: req.user._id } }).select("name email").limit(10);
  res.json(users);
}));

app.get("/api/projects", auth, handle(async (req, res) => {
  const projects = await Project.find({ members: req.user._id }).populate("owner", "name email").populate("members", "name email").sort({ updatedAt: -1 });
  res.json(projects);
}));

app.post("/api/projects", auth, handle(async (req, res) => {
  if (!req.body.name?.trim()) return res.status(400).json({ message: "Project name is required." });
  const project = await Project.create({ name: req.body.name, description: req.body.description, owner: req.user._id, members: [req.user._id] });
  await logActivity(project._id, req.user._id, `created project "${project.name}"`);
  res.status(201).json(await project.populate("owner members", "name email"));
}));

app.get("/api/projects/:id", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  const project = await Project.findById(req.params.id).populate("owner members", "name email");
  res.json(project);
}));

app.put("/api/projects/:id", auth, handle(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(403).json({ message: "Only the project owner can edit this project." });
  project.name = req.body.name || project.name;
  project.description = req.body.description ?? project.description;
  await project.save();
  await logActivity(project._id, req.user._id, "updated project details");
  res.json(project);
}));

app.delete("/api/projects/:id", auth, handle(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(403).json({ message: "Only the owner can delete this project." });
  await Promise.all([Task.deleteMany({ project: project._id }), Milestone.deleteMany({ project: project._id }), Comment.deleteMany({ project: project._id }), ProjectFile.deleteMany({ project: project._id }), Activity.deleteMany({ project: project._id }), project.deleteOne()]);
  res.json({ message: "Project deleted." });
}));

app.post("/api/projects/:id/members", auth, handle(async (req, res) => {
  const project = await Project.findOne({ _id: req.params.id, owner: req.user._id });
  if (!project) return res.status(403).json({ message: "Only the owner can add members." });
  const member = await User.findOne({ email: (req.body.email || "").toLowerCase() });
  if (!member) return res.status(404).json({ message: "No registered student found with that email." });
  if (!project.members.some(id => id.equals(member._id))) project.members.push(member._id);
  await project.save();
  await logActivity(project._id, req.user._id, `added ${member.name} to the team`);
  res.json(await project.populate("owner members", "name email"));
}));

app.get("/api/projects/:id/tasks", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  res.json(await Task.find({ project: req.params.id }).populate("assignee", "name email").populate("createdBy", "name").sort({ createdAt: -1 }));
}));

app.post("/api/projects/:id/tasks", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(403).json({ message: "Not a project member." });
  const task = await Task.create({ ...req.body, project: req.params.id, createdBy: req.user._id });
  await logActivity(req.params.id, req.user._id, `created task "${task.title}"`);
  res.status(201).json(await task.populate("assignee", "name email"));
}));

app.put("/api/tasks/:taskId", auth, handle(async (req, res) => {
  const task = await Task.findById(req.params.taskId);
  if (!task || !await isMember(task.project, req.user._id)) return res.status(404).json({ message: "Task not found." });
  const allowed = ["title", "description", "status", "priority", "assignee", "dueDate"];
  allowed.forEach(key => { if (req.body[key] !== undefined) task[key] = req.body[key] || undefined; });
  await task.save();
  await logActivity(task.project, req.user._id, `updated task "${task.title}"`);
  res.json(await task.populate("assignee", "name email"));
}));

app.delete("/api/tasks/:taskId", auth, handle(async (req, res) => {
  const task = await Task.findById(req.params.taskId);
  if (!task || !await isMember(task.project, req.user._id)) return res.status(404).json({ message: "Task not found." });
  await task.deleteOne();
  await Comment.deleteMany({ task: task._id });
  await logActivity(task.project, req.user._id, `deleted task "${task.title}"`);
  res.json({ message: "Task deleted." });
}));

app.get("/api/projects/:id/milestones", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  res.json(await Milestone.find({ project: req.params.id }).sort({ dueDate: 1 }));
}));
app.post("/api/projects/:id/milestones", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(403).json({ message: "Not a project member." });
  const milestone = await Milestone.create({ ...req.body, project: req.params.id });
  await logActivity(req.params.id, req.user._id, `created milestone "${milestone.title}"`);
  res.status(201).json(milestone);
}));
app.patch("/api/milestones/:id", auth, handle(async (req, res) => {
  const milestone = await Milestone.findById(req.params.id);
  if (!milestone || !await isMember(milestone.project, req.user._id)) return res.status(404).json({ message: "Milestone not found." });
  milestone.completed = !milestone.completed;
  await milestone.save();
  await logActivity(milestone.project, req.user._id, `${milestone.completed ? "completed" : "reopened"} milestone "${milestone.title}"`);
  res.json(milestone);
}));

app.get("/api/projects/:id/comments", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  res.json(await Comment.find({ project: req.params.id }).populate("user", "name").sort({ createdAt: -1 }));
}));
app.post("/api/projects/:id/comments", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(403).json({ message: "Not a project member." });
  if (!req.body.text?.trim()) return res.status(400).json({ message: "Comment cannot be empty." });
  const comment = await Comment.create({ project: req.params.id, user: req.user._id, text: req.body.text });
  await logActivity(req.params.id, req.user._id, "posted a project comment");
  res.status(201).json(await comment.populate("user", "name"));
}));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`)
});
const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024 } });
app.get("/api/projects/:id/files", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  res.json(await ProjectFile.find({ project: req.params.id }).populate("uploadedBy", "name").sort({ createdAt: -1 }));
}));
app.post("/api/projects/:id/files", auth, upload.single("file"), handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(403).json({ message: "Not a project member." });
  if (!req.file) return res.status(400).json({ message: "Choose a file." });
  const record = await ProjectFile.create({ project: req.params.id, originalName: req.file.originalname, storedName: req.file.filename, uploadedBy: req.user._id });
  await logActivity(req.params.id, req.user._id, `uploaded "${req.file.originalname}"`);
  res.status(201).json(record);
}));
app.get("/api/projects/:id/activities", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  res.json(await Activity.find({ project: req.params.id }).populate("user", "name").sort({ createdAt: -1 }).limit(40));
}));
app.get("/api/projects/:id/report", auth, handle(async (req, res) => {
  if (!await isMember(req.params.id, req.user._id)) return res.status(404).json({ message: "Project not found." });
  const tasks = await Task.find({ project: req.params.id }).populate("assignee", "name");
  const total = tasks.length, done = tasks.filter(t => t.status === "Done").length;
  const byMember = {};
  tasks.forEach(t => {
    const name = t.assignee?.name || "Unassigned";
    byMember[name] = byMember[name] || { total: 0, done: 0 };
    byMember[name].total++;
    if (t.status === "Done") byMember[name].done++;
  });
  res.json({ total, done, inProgress: tasks.filter(t => t.status === "In Progress").length, todo: tasks.filter(t => t.status === "Todo").length, percentage: total ? Math.round(done / total * 100) : 0, byMember });
}));

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.name === "MulterError" ? 400 : 500).json({ message: err.name === "MulterError" ? err.message : "Server error. Check backend terminal." });
});

const PORT = process.env.PORT || 5000;
mongoose.connect(process.env.MONGO_URI)
  .then(() => app.listen(PORT, () => console.log(`TeamForge API running on http://localhost:${PORT}`)))
  .catch(err => { console.error("MongoDB connection failed:", err.message); process.exit(1); });
