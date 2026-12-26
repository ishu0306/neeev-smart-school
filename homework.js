import { getApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import {
    getFirestore, collection, addDoc, deleteDoc, doc, getDoc, getDocs, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

/* Uses the Firebase app that app.js already started (this file must load after app.js). */
const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");

/* Anything typed by a person is escaped before it goes into the page. */
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function todayString() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysUntil(dateString) {
    const a = new Date(dateString + "T00:00:00");
    const b = new Date(todayString() + "T00:00:00");
    return Math.round((a - b) / 86400000);
}

/* Same class/section cleaning as app.js: "Class 9", "9A", "9-A", "9 A", "SECTION A" all work. */
function normalizeClassSection(data) {
    let cls = String(data.class || "").trim().toUpperCase().replace(/^CLASS\s*/i, "").trim();
    let sec = String(data.section || "").trim().toUpperCase().replace(/^SECTION\s*/i, "").trim();
    const combined = cls.match(/^(\d+)\s*-?\s*([A-Z])$/);
    if (combined) {
        cls = combined[1];
        if (!sec) sec = combined[2];
    }
    return { cls, sec };
}

function dueBadge(dueDate) {
    const d = daysUntil(dueDate);
    if (d < 0) return `<span class="hw-due late">Past due</span>`;
    if (d === 0) return `<span class="hw-due soon">Due today</span>`;
    if (d === 1) return `<span class="hw-due soon">Due tomorrow</span>`;
    return `<span class="hw-due">Due in ${d} days</span>`;
}

function homeworkCard(hw, withDelete) {
    return `
        <div class="hw-item">
            <div class="hw-top">
                <span class="hw-subject">${esc(hw.subject)}</span>
                ${dueBadge(hw.dueDate)}
            </div>
            <h3>${esc(hw.title)}</h3>
            ${hw.description ? `<p>${esc(hw.description)}</p>` : ""}
            <div class="hw-meta">
                ${withDelete ? `Class ${esc(hw.class)}-${esc(hw.section)} · ` : `Given by ${esc(hw.teacherName || "your teacher")} · `}
                Due ${esc(hw.dueDate)}
            </div>
            ${withDelete ? `<button class="hw-del" onclick="deleteHomework('${esc(hw.id)}')">Delete</button>` : ""}
        </div>`;
}

/* =========================================
   STUDENT: SEE HOMEWORK
========================================= */

window.openHomework = async function () {
    hide("dashboardPage");
    show("homeworkPage");

    const list = $("homeworkList");
    list.innerHTML = `<p class="hw-empty">Loading homework...</p>`;

    const user = auth.currentUser;
    if (!user) {
        list.innerHTML = `<p class="hw-empty">Please login again.</p>`;
        return;
    }

    try {
        const profile = await getDoc(doc(db, "user", user.uid));
        if (!profile.exists()) {
            list.innerHTML = `<p class="hw-empty">Your profile was not found.</p>`;
            return;
        }

        const { cls, sec } = normalizeClassSection(profile.data());
        $("homeworkClassLabel").textContent = `Class ${cls}-${sec}`;

        const snap = await getDocs(query(
            collection(db, "homework"),
            where("class", "==", cls),
            where("section", "==", sec)
        ));

        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const upcoming = items.filter((h) => daysUntil(h.dueDate) >= 0)
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        const past = items.filter((h) => daysUntil(h.dueDate) < 0)
            .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

        const all = [...upcoming, ...past];
        list.innerHTML = all.length
            ? all.map((h) => homeworkCard(h, false)).join("")
            : `<p class="hw-empty">No homework yet. Enjoy!</p>`;
    } catch (error) {
        console.error("Homework error:", error);
        list.innerHTML = `<p class="hw-empty">Could not load homework: ${esc(error.message)}</p>`;
    }
};

window.closeHomework = function () {
    hide("homeworkPage");
    show("dashboardPage");
};

/* =========================================
   TEACHER: GIVE HOMEWORK
========================================= */

async function loadTeacherHomework() {
    const list = $("teacherHomeworkList");
    const user = auth.currentUser;
    if (!user) return;

    list.innerHTML = `<p class="hw-empty">Loading...</p>`;

    try {
        const snap = await getDocs(query(collection(db, "homework"), where("createdBy", "==", user.uid)));
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => b.dueDate.localeCompare(a.dueDate));

        list.innerHTML = items.length
            ? items.map((h) => homeworkCard(h, true)).join("")
            : `<p class="hw-empty">You have not assigned any homework yet.</p>`;
    } catch (error) {
        console.error("Teacher homework error:", error);
        list.innerHTML = `<p class="hw-empty">Could not load: ${esc(error.message)}</p>`;
    }
}

window.openTeacherHomework = async function () {
    hide("teacherDashboard");
    show("teacherHomeworkPage");
    if (!$("hwDue").value) $("hwDue").value = todayString();
    await loadTeacherHomework();
};

window.closeTeacherHomework = function () {
    hide("teacherHomeworkPage");
    show("teacherDashboard");
};

window.assignHomework = async function () {
    const message = $("teacherHomeworkMessage");
    const user = auth.currentUser;

    const subject = $("hwSubject").value.trim();
    const title = $("hwTitle").value.trim();
    const description = $("hwDetails").value.trim();
    const dueDate = $("hwDue").value;
    const cls = $("hwClass").value;
    const sec = $("hwSection").value;

    if (!user) { message.textContent = "Teacher is not logged in."; return; }
    if (!subject || !title || !dueDate) {
        message.textContent = "Please fill subject, title and due date.";
        return;
    }

    message.textContent = "Saving...";

    try {
        const profile = await getDoc(doc(db, "user", user.uid));
        const teacherName = profile.exists() ? (profile.data().name || "Teacher") : "Teacher";

        await addDoc(collection(db, "homework"), {
            class: cls,
            section: sec,
            subject,
            title,
            description,
            dueDate,
            createdBy: user.uid,
            teacherName,
            createdAt: serverTimestamp()
        });

        $("hwTitle").value = "";
        $("hwDetails").value = "";
        message.textContent = `✅ Homework assigned to Class ${cls}-${sec}.`;
        await loadTeacherHomework();
    } catch (error) {
        console.error("Assign homework error:", error);
        message.textContent = "❌ Could not save: " + error.message;
    }
};

window.deleteHomework = async function (id) {
    if (!confirm("Delete this homework?")) return;
    try {
        await deleteDoc(doc(db, "homework", id));
        await loadTeacherHomework();
    } catch (error) {
        console.error("Delete homework error:", error);
        $("teacherHomeworkMessage").textContent = "❌ Could not delete: " + error.message;
    }
};

/* =========================================
   LOGOUT: also hide the homework pages
========================================= */

const originalLogout = window.logoutUser;

window.logoutUser = async function () {
    hide("homeworkPage");
    hide("teacherHomeworkPage");
    $("teacherHomeworkMessage").textContent = "";
    if (originalLogout) await originalLogout();
};