import { getApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import {
    getFirestore, collection, doc, getDoc, getDocs, query, where, writeBatch, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

/* Uses the Firebase app that app.js already started (this file must load after app.js). */
const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* =========================================
   GRADE SCALE: change the numbers here
========================================= */

export const GRADES = [
    { min: 80, grade: "A", css: "g-a" },
    { min: 60, grade: "B", css: "g-b" },
    { min: 40, grade: "C", css: "g-c" },
    { min: 0,  grade: "D", css: "g-d" }
];

export function gradeFor(percent) {
    return GRADES.find((g) => percent >= g.min) || GRADES[GRADES.length - 1];
}

function gradeChip(percent, prefix = "") {
    const g = gradeFor(percent);
    return `<span class="grade ${g.css}">${prefix}${g.grade}</span>`;
}

function gradeHint() {
    const parts = GRADES.map((g, i) =>
        i === GRADES.length - 1 ? `${g.grade} below ${GRADES[i - 1].min}%` : `${g.grade} ${g.min}%+`);
    document.querySelectorAll(".grade-hint").forEach((el) => { el.textContent = "Grades: " + parts.join(" · "); });
}

/* Same cleaning as app.js: "Class 9", "9A", "9-A", "9 A", "SECTION A" all work. */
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

const slug = (s) => String(s).trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
const millis = (m) => (m.updatedAt && m.updatedAt.toMillis ? m.updatedAt.toMillis() : Date.now());
const percentOf = (m) => (Number(m.maxMarks) > 0 ? (Number(m.marks) / Number(m.maxMarks)) * 100 : 0);

/* =========================================
   STUDENT: SEE MARKS
========================================= */

window.openMarks = async function () {
    hide("dashboardPage");
    show("marksPage");
    gradeHint();

    const list = $("marksList");
    const summary = $("marksSummary");
    summary.innerHTML = "";
    list.innerHTML = `<p class="hw-empty">Loading marks...</p>`;

    const user = auth.currentUser;
    if (!user) {
        list.innerHTML = `<p class="hw-empty">Please login again.</p>`;
        return;
    }

    try {
        const snap = await getDocs(query(collection(db, "testMarks"), where("studentUid", "==", user.uid)));
        const items = snap.docs.map((d) => d.data()).sort((a, b) => millis(b) - millis(a));

        if (items.length === 0) {
            list.innerHTML = `<p class="hw-empty">No test marks yet.</p>`;
            return;
        }

        const average = items.reduce((sum, m) => sum + percentOf(m), 0) / items.length;
        const g = gradeFor(average);

        summary.innerHTML = `
            <div class="mk-summary">
                <div class="mk-big">${g.grade}</div>
                <div>
                    <strong>Overall: ${average.toFixed(1)}%</strong><br>
                    <small>Average of ${items.length} test${items.length === 1 ? "" : "s"}</small>
                </div>
            </div>`;

        list.innerHTML = items.map((m) => {
            const pct = percentOf(m);
            return `
                <div class="hw-item">
                    <div class="hw-top">
                        <span class="hw-subject">${esc(m.subject)}</span>
                        ${gradeChip(pct, "Grade ")}
                    </div>
                    <h3>${esc(m.testName)}</h3>
                    <p class="mk-score">${esc(m.marks)} / ${esc(m.maxMarks)} <small>(${pct.toFixed(1)}%)</small></p>
                </div>`;
        }).join("");
    } catch (error) {
        console.error("Marks error:", error);
        list.innerHTML = `<p class="hw-empty">Could not load marks: ${esc(error.message)}</p>`;
    }
};

window.closeMarks = function () {
    hide("marksPage");
    show("dashboardPage");
};

/* =========================================
   TEACHER: ENTER MARKS FOR A CLASS
========================================= */

let sheet = null; /* what is currently loaded: test key, class, section, subject, test, max */

function resetSheet() {
    sheet = null;
    $("markSheet").innerHTML = "";
    $("saveMarksBtn").classList.add("hidden");
}

window.openTeacherMarks = function () {
    hide("teacherDashboard");
    show("teacherMarksPage");
    gradeHint();
};

window.closeTeacherMarks = function () {
    hide("teacherMarksPage");
    show("teacherDashboard");
};

window.loadMarkSheet = async function () {
    const message = $("teacherMarksMessage");
    const cls = $("mkClass").value;
    const sec = $("mkSection").value;
    const subject = $("mkSubject").value.trim();
    const testName = $("mkTest").value.trim();
    const max = Number($("mkMax").value);

    if (!subject || !testName || !(max > 0)) {
        message.textContent = "Please fill subject, test name and total marks.";
        return;
    }

    message.textContent = "Loading students...";
    resetSheet();

    try {
        const testKey = `${cls}-${sec}_${slug(subject)}_${slug(testName)}`;

        const [usersSnap, marksSnap] = await Promise.all([
            getDocs(collection(db, "user")),
            getDocs(query(collection(db, "testMarks"), where("testKey", "==", testKey)))
        ]);

        const existing = {};
        marksSnap.forEach((d) => { existing[d.data().studentUid] = d.data().marks; });

        const students = [];
        usersSnap.forEach((d) => {
            const data = d.data();
            if (String(data.role || "").trim().toLowerCase() !== "student") return;
            const s = normalizeClassSection(data);
            if (s.cls === cls && s.sec === sec) {
                students.push({ uid: d.id, name: data.name || "Unnamed Student", rollNo: data.rollNo || "" });
            }
        });

        students.sort((a, b) => String(a.rollNo).localeCompare(String(b.rollNo), undefined, { numeric: true }));

        if (students.length === 0) {
            message.textContent = `No students found for Class ${cls}-${sec}.`;
            return;
        }

        sheet = { testKey, cls, sec, subject, testName, max, students };

        $("markSheet").innerHTML = students.map((s) => {
            const value = existing[s.uid] ?? "";
            const chip = value === "" ? "" : gradeChip((Number(value) / max) * 100);
            return `
                <div class="mk-row">
                    <div>
                        <strong>${esc(s.name)}</strong><br>
                        <small>Roll No: ${esc(s.rollNo || "N/A")}</small>
                    </div>
                    <div class="mk-entry">
                        <input type="number" min="0" max="${max}" step="any" data-uid="${esc(s.uid)}"
                               value="${esc(value)}" aria-label="Marks for ${esc(s.name)}">
                        <span class="mk-grade" id="mk-grade-${esc(s.uid)}">${chip}</span>
                    </div>
                </div>`;
        }).join("");

        $("saveMarksBtn").classList.remove("hidden");
        message.textContent = `${students.length} student(s) loaded. Marks are out of ${max}.`;
    } catch (error) {
        console.error("Load mark sheet error:", error);
        message.textContent = "❌ Could not load: " + error.message;
    }
};

window.saveMarks = async function () {
    const message = $("teacherMarksMessage");
    const user = auth.currentUser;

    if (!user) { message.textContent = "Teacher is not logged in."; return; }
    if (!sheet) { message.textContent = "Please load the students first."; return; }

    const batch = writeBatch(db);
    let count = 0;

    for (const input of $("markSheet").querySelectorAll("input[data-uid]")) {
        const raw = input.value.trim();
        if (raw === "") continue;

        const value = Number(raw);
        const student = sheet.students.find((s) => s.uid === input.dataset.uid);

        if (Number.isNaN(value) || value < 0 || value > sheet.max) {
            message.textContent = `❌ Marks for ${student.name} must be between 0 and ${sheet.max}.`;
            return;
        }

        batch.set(doc(db, "testMarks", `${sheet.testKey}__${student.uid}`), {
            studentUid: student.uid,
            studentName: student.name,
            rollNo: student.rollNo,
            class: sheet.cls,
            section: sheet.sec,
            subject: sheet.subject,
            testName: sheet.testName,
            testKey: sheet.testKey,
            maxMarks: sheet.max,
            marks: value,
            createdBy: user.uid,
            updatedAt: serverTimestamp()
        });
        count++;
    }

    if (count === 0) { message.textContent = "Please enter marks for at least one student."; return; }

    message.textContent = "Saving marks...";

    try {
        await batch.commit();
        message.textContent = `✅ Marks saved for ${count} student(s).`;
    } catch (error) {
        console.error("Save marks error:", error);
        message.textContent = "❌ Could not save: " + error.message;
    }
};

document.addEventListener("DOMContentLoaded", () => {
    /* show the grade live while the teacher types */
    $("markSheet").addEventListener("input", (e) => {
        const input = e.target;
        if (!input.matches || !input.matches("input[data-uid]") || !sheet) return;
        const chip = $("mk-grade-" + input.dataset.uid);
        const value = input.value.trim();
        chip.innerHTML = value === "" || Number.isNaN(Number(value)) ? "" : gradeChip((Number(value) / sheet.max) * 100);
    });

    /* changing class, subject, test or total clears the list so old data is never saved to a new test */
    ["mkClass", "mkSection", "mkSubject", "mkTest", "mkMax"].forEach((id) => {
        $(id).addEventListener("change", () => { resetSheet(); $("teacherMarksMessage").textContent = ""; });
    });
});

/* =========================================
   LOGOUT: also hide the marks pages
========================================= */

const originalLogout = window.logoutUser;

window.logoutUser = async function () {
    hide("marksPage");
    hide("teacherMarksPage");
    resetSheet();
    $("teacherMarksMessage").textContent = "";
    if (originalLogout) await originalLogout();
};