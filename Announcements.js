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

/* createdAt is empty for a moment right after saving, so treat that as "now". */
function millis(a) {
    return a.createdAt && a.createdAt.toMillis ? a.createdAt.toMillis() : Date.now();
}

function dateLabel(a) {
    return new Date(millis(a)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function audienceLabel(a) {
    return a.audience === "class" ? `Class ${esc(a.class)}-${esc(a.section)}` : "Whole school";
}

function announcementCard(a, withDelete) {
    return `
        <div class="hw-item ann-item ${a.important ? "important" : ""}">
            <div class="hw-top">
                <span class="hw-subject">${audienceLabel(a)}</span>
                ${a.important ? `<span class="hw-due late">Important</span>` : ""}
            </div>
            <h3>${esc(a.title)}</h3>
            <p>${esc(a.message)}</p>
            <div class="hw-meta">${esc(a.teacherName || "School")} · ${dateLabel(a)}</div>
            ${withDelete ? `<button class="hw-del" onclick="deleteAnnouncement('${esc(a.id)}')">Delete</button>` : ""}
        </div>`;
}

/* =========================================
   STUDENT: READ ANNOUNCEMENTS
========================================= */

window.openAnnouncements = async function () {
    hide("dashboardPage");
    show("announcementsPage");

    const list = $("announcementsList");
    list.innerHTML = `<p class="hw-empty">Loading announcements...</p>`;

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

        /* two simple queries: for everyone, and for this student's class */
        const [forAll, forClass] = await Promise.all([
            getDocs(query(collection(db, "announcements"), where("audience", "==", "all"))),
            getDocs(query(
                collection(db, "announcements"),
                where("audience", "==", "class"),
                where("class", "==", cls),
                where("section", "==", sec)
            ))
        ]);

        const items = [...forAll.docs, ...forClass.docs].map((d) => ({ id: d.id, ...d.data() }));

        /* important first, then newest first */
        items.sort((a, b) => (Number(!!b.important) - Number(!!a.important)) || (millis(b) - millis(a)));

        list.innerHTML = items.length
            ? items.map((a) => announcementCard(a, false)).join("")
            : `<p class="hw-empty">No announcements right now.</p>`;
    } catch (error) {
        console.error("Announcements error:", error);
        list.innerHTML = `<p class="hw-empty">Could not load announcements: ${esc(error.message)}</p>`;
    }
};

window.closeAnnouncements = function () {
    hide("announcementsPage");
    show("dashboardPage");
};

/* =========================================
   TEACHER: SEND ANNOUNCEMENTS
========================================= */

async function loadTeacherAnnouncements() {
    const list = $("teacherAnnouncementList");
    const user = auth.currentUser;
    if (!user) return;

    list.innerHTML = `<p class="hw-empty">Loading...</p>`;

    try {
        const snap = await getDocs(query(collection(db, "announcements"), where("createdBy", "==", user.uid)));
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => millis(b) - millis(a));

        list.innerHTML = items.length
            ? items.map((a) => announcementCard(a, true)).join("")
            : `<p class="hw-empty">You have not sent any announcements yet.</p>`;
    } catch (error) {
        console.error("Teacher announcements error:", error);
        list.innerHTML = `<p class="hw-empty">Could not load: ${esc(error.message)}</p>`;
    }
}

function updateAudienceRow() {
    const forClass = $("annAudience").value === "class";
    $("annClassRow").classList.toggle("hidden", !forClass);
    $("annSectionRow").classList.toggle("hidden", !forClass);
}

window.openTeacherAnnouncements = async function () {
    hide("teacherDashboard");
    show("teacherAnnouncementsPage");
    updateAudienceRow();
    await loadTeacherAnnouncements();
};

window.closeTeacherAnnouncements = function () {
    hide("teacherAnnouncementsPage");
    show("teacherDashboard");
};

window.sendAnnouncement = async function () {
    const message = $("teacherAnnouncementMessage");
    const user = auth.currentUser;

    const title = $("annTitle").value.trim();
    const text = $("annMessage").value.trim();
    const audience = $("annAudience").value;
    const important = $("annImportant").checked;

    if (!user) { message.textContent = "Teacher is not logged in."; return; }
    if (!title || !text) { message.textContent = "Please write a title and a message."; return; }

    message.textContent = "Sending...";

    try {
        const profile = await getDoc(doc(db, "user", user.uid));
        const teacherName = profile.exists() ? (profile.data().name || "Teacher") : "Teacher";

        const data = {
            title,
            message: text,
            audience,
            important,
            createdBy: user.uid,
            teacherName,
            createdAt: serverTimestamp()
        };

        if (audience === "class") {
            data.class = $("annClass").value;
            data.section = $("annSection").value;
        }

        await addDoc(collection(db, "announcements"), data);

        $("annTitle").value = "";
        $("annMessage").value = "";
        $("annImportant").checked = false;
        message.textContent = "✅ Announcement sent.";
        await loadTeacherAnnouncements();
    } catch (error) {
        console.error("Send announcement error:", error);
        message.textContent = "❌ Could not send: " + error.message;
    }
};

window.deleteAnnouncement = async function (id) {
    if (!confirm("Delete this announcement?")) return;
    try {
        await deleteDoc(doc(db, "announcements", id));
        await loadTeacherAnnouncements();
    } catch (error) {
        console.error("Delete announcement error:", error);
        $("teacherAnnouncementMessage").textContent = "❌ Could not delete: " + error.message;
    }
};

document.addEventListener("DOMContentLoaded", () => {
    const audience = $("annAudience");
    if (audience) audience.addEventListener("change", updateAudienceRow);
});

/* =========================================
   LOGOUT: also hide the announcement pages
========================================= */

const originalLogout = window.logoutUser;

window.logoutUser = async function () {
    hide("announcementsPage");
    hide("teacherAnnouncementsPage");
    $("teacherAnnouncementMessage").textContent = "";
    if (originalLogout) await originalLogout();
};