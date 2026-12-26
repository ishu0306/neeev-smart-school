import { getApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import {
    getFirestore, collection, doc, getDoc, getDocs, query, where
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

/* The grade scale lives in marks.js, so changing it there changes it here too. */
import { gradeFor } from "./Marks.js";

/* Uses the Firebase app that app.js already started (this file must load after app.js). */
const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const percentOf = (m) => (Number(m.maxMarks) > 0 ? (Number(m.marks) / Number(m.maxMarks)) * 100 : 0);
const clamp = (n) => Math.max(0, Math.min(100, n));

window.openPerformance = async function () {
    hide("dashboardPage");
    show("performancePage");

    const body = $("performanceBody");
    body.innerHTML = `<p class="hw-empty">Loading performance...</p>`;

    const user = auth.currentUser;
    if (!user) {
        body.innerHTML = `<p class="hw-empty">Please login again.</p>`;
        return;
    }

    try {
        const [attendanceSnap, marksSnap] = await Promise.all([
            getDoc(doc(db, "attendance", user.uid)),
            getDocs(query(collection(db, "testMarks"), where("studentUid", "==", user.uid)))
        ]);

        /* ---------- attendance tile ---------- */

        let attendanceTile = `
            <div class="pf-tile pf-att">
                <span>Attendance</span>
                <strong>--</strong>
                <small>No record yet</small>
            </div>`;
        let attendancePercent = null;

        if (attendanceSnap.exists()) {
            const a = attendanceSnap.data();
            const total = Number(a.totaldays || 0);
            const present = Number(a.presentdays || 0);
            if (total > 0) {
                attendancePercent = (present / total) * 100;
                attendanceTile = `
                    <div class="pf-tile pf-att">
                        <span>Attendance</span>
                        <strong>${attendancePercent.toFixed(1)}%</strong>
                        <small>${present} of ${total} days present</small>
                    </div>`;
            }
        }

        /* ---------- marks tile and subject bars ---------- */

        const tests = marksSnap.docs.map((d) => d.data());
        let marksTile = `
            <div class="pf-tile pf-marks">
                <span>Test average</span>
                <strong>--</strong>
                <small>No test marks yet</small>
            </div>`;
        let subjectsHtml = "";
        const subjects = [];

        if (tests.length > 0) {
            const average = tests.reduce((sum, m) => sum + percentOf(m), 0) / tests.length;
            const g = gradeFor(average);
            marksTile = `
                <div class="pf-tile pf-marks">
                    <span>Test average</span>
                    <strong>${average.toFixed(1)}%</strong>
                    <small>Grade ${g.grade} · ${tests.length} test${tests.length === 1 ? "" : "s"}</small>
                </div>`;

            /* group tests by subject (Maths and maths count as one) */
            const bySubject = {};
            tests.forEach((m) => {
                const key = String(m.subject || "").trim().toLowerCase();
                (bySubject[key] = bySubject[key] || { name: m.subject, percents: [] }).percents.push(percentOf(m));
            });

            Object.values(bySubject).forEach((s) => {
                subjects.push({ name: s.name, average: s.percents.reduce((x, y) => x + y, 0) / s.percents.length });
            });
            subjects.sort((a, b) => b.average - a.average);

            subjectsHtml = `<h3 class="pf-h">Subjects</h3>` + subjects.map((s) => {
                const sg = gradeFor(s.average);
                return `
                    <div class="pf-subject">
                        <div class="pf-sub-top">
                            <strong>${esc(s.name)}</strong>
                            <span class="grade ${sg.css}">${sg.grade}</span>
                            <small>${s.average.toFixed(1)}%</small>
                        </div>
                        <div class="pf-bar"><i class="${sg.css}" style="width:${clamp(s.average).toFixed(1)}%"></i></div>
                    </div>`;
            }).join("");
        }

        /* ---------- short notes ---------- */

        const notes = [];
        if (attendancePercent !== null && attendancePercent < 75) {
            notes.push("Your attendance is below 75%. Try to attend school regularly.");
        }
        if (subjects.length >= 2) {
            const best = subjects[0];
            const weakest = subjects[subjects.length - 1];
            notes.push(`Strongest subject: ${esc(best.name)} (${best.average.toFixed(0)}%).`);
            if (weakest.average < 60) {
                notes.push(`Needs more practice: ${esc(weakest.name)} (${weakest.average.toFixed(0)}%).`);
            }
        }

        body.innerHTML = `
            <div class="pf-tiles">${attendanceTile}${marksTile}</div>
            ${subjectsHtml}
            ${notes.length ? `<div class="pf-note">${notes.join("<br>")}</div>` : ""}`;
    } catch (error) {
        console.error("Performance error:", error);
        body.innerHTML = `<p class="hw-empty">Could not load performance: ${esc(error.message)}</p>`;
    }
};

window.closePerformance = function () {
    hide("performancePage");
    show("dashboardPage");
};

/* =========================================
   LOGOUT: also hide the performance page
========================================= */

const originalLogout = window.logoutUser;

window.logoutUser = async function () {
    hide("performancePage");
    if (originalLogout) await originalLogout();
};