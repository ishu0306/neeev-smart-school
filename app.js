
import {
    initializeApp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";

import {
    getAuth,
    signInWithEmailAndPassword,
    signOut
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
    getFirestore,
    doc,
    getDoc,
    setDoc,
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";


/* ==============================
   FIREBASE CONFIG
============================== */

const firebaseConfig = {
    apiKey: "AIzaSyAzvvoWf9WHUYMB7FDnvJru-u8YDYHgB8Q",
    authDomain: "neeev-smat-school.firebaseapp.com",
    projectId: "neeev-smat-school",
    storageBucket: "neeev-smat-school.firebasestorage.app",
    messagingSenderId: "339652519595",
    appId: "1:339652519595:web:2327ecdbea3ee2743ef9ee",
    measurementId: "G-R096916RTL"
};


/* ==============================
   FIREBASE INITIALIZATION
============================== */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);


/* ==============================
   VARIABLES AND SMALL HELPERS
============================== */

let selectedRole = "";
let teacherAttendanceData = {};

const $ = (id) => document.getElementById(id);
const show = (id) => $(id).classList.remove("hidden");
const hide = (id) => $(id).classList.add("hidden");


/* ==============================
   CLASS / SECTION NORMALIZATION
============================== */

function normalizeRole(value) {
    return String(value || "")
        .trim()
        .toLowerCase();
}


function normalizeSection(value) {
    return String(value || "")
        .trim()
        .toUpperCase()
        .replace(/^SECTION\s*/i, "")
        .trim();
}


function normalizeClassAndSection(classValue, sectionValue) {

    let className = String(classValue || "")
        .trim()
        .toUpperCase();

    let sectionName = normalizeSection(sectionValue);

    // Remove CLASS prefix
    className = className
        .replace(/^CLASS\s*/i, "")
        .trim();

    // Support formats: 9A, 9-A, 9 A
    const combinedMatch = className.match(
        /^(\d+)\s*-?\s*([A-Z])$/
    );

    if (combinedMatch) {

        className = combinedMatch[1];

        // Use section from class only if section is missing
        if (!sectionName) {
            sectionName = combinedMatch[2];
        }
    }

    return {
        className: className,
        sectionName: sectionName
    };
}


/* ==============================
   SELECT ROLE
============================== */

window.selectRole = function(role) {

    selectedRole = role;

    $("selectedRole").textContent = role + " Login";

    $("message").textContent = "";
};


/* ==============================
   LOGIN
============================== */

window.loginUser = async function() {

    const email = $("email").value.trim();
    const password = $("password").value.trim();

    if (!email || !password) {
        alert("Please enter email and password.");
        return;
    }

    try {

        const userCredential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        const user = userCredential.user;

        console.log("Logged in UID:", user.uid);

        const userDoc = await getDoc(
            doc(db, "user", user.uid)
        );

        if (!userDoc.exists()) {

            alert("User profile not found in Firestore.");

            await signOut(auth);
            return;
        }

        const userData = userDoc.data();

        console.log("User data:", userData);

        hide("loginPage");

        const role = normalizeRole(userData.role);

        // TEACHER LOGIN
        if (role === "teacher") {

            hide("dashboardPage");
            hide("profilePage");
            hide("attendancePage");
            hide("teacherAttendancePage");
            show("teacherDashboard");

            const teacherName = $("teacherName");

            if (teacherName) {
                teacherName.textContent =
                    "Welcome, " + (userData.name || "Teacher");
            }

            console.log("Teacher Dashboard opened");

        }

        // STUDENT LOGIN
        else if (role === "student") {

            hide("teacherDashboard");
            hide("teacherAttendancePage");
            show("dashboardPage");

            console.log("Student Dashboard opened");

        }

        else {

            alert("Invalid user role in Firestore: " + role);

            await signOut(auth);

            show("loginPage");
        }

    }

    catch (error) {

        console.error("Login error:", error);

        alert("Login failed: " + error.message);
    }
};


/* ==============================
   OPEN PROFILE
============================== */

window.openProfile = async function() {

    hide("dashboardPage");
    show("profilePage");

    const user = auth.currentUser;

    if (!user) {

        $("profilePage").innerHTML = `
            <div class="profile-card">
                <h2>Profile</h2>
                <p>Please login again.</p>
            </div>
        `;

        return;
    }

    try {

        const userRef = doc(db, "user", user.uid);

        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {

            $("profilePage").innerHTML = `
                <div class="profile-card">
                    <h2>Profile Not Found</h2>
                    <p>Your student profile is not available.</p>
                    <button onclick="closeProfile()">Back</button>
                </div>
            `;

            return;
        }

        const data = userSnap.data();

        console.log("PROFILE DATA:", data);

        $("profilePage").innerHTML = `

            <div class="profile-card">

                <button class="back-btn" onclick="closeProfile()">
                    ← Back to Dashboard
                </button>

                <div class="profile-icon"></div>

                <h2>Student Profile</h2>

                <div class="profile-info">

                    <div class="profile-row">
                        <span>Name</span>
                        <strong>${data.name || "Not available"}</strong>
                    </div>

                    <div class="profile-row">
                        <span>Class</span>
                        <strong>${data.class || "Not available"}</strong>
                    </div>

                    <div class="profile-row">
                        <span>Section</span>
                        <strong>${data.section || "Not available"}</strong>
                    </div>

                    <div class="profile-row">
                        <span>Roll Number</span>
                        <strong>${data.rollNo || "Not available"}</strong>
                    </div>

                    <div class="profile-row">
                        <span>Role</span>
                        <strong>${data.role || "Student"}</strong>
                    </div>

                    <div class="profile-row">
                        <span>Email</span>
                        <strong>${user.email || "Not available"}</strong>
                    </div>

                </div>

            </div>
        `;

    }

    catch (error) {

        console.error("Profile display error:", error);

        $("profilePage").innerHTML = `
            <div class="profile-card">
                <h2>Profile Error</h2>
                <p>${error.message}</p>
                <button class="back-btn" onclick="closeProfile()">
                    ← Back
                </button>
            </div>
        `;
    }
};


/* ==============================
   CLOSE PROFILE
============================== */

window.closeProfile = function() {

    hide("profilePage");
    show("dashboardPage");
};


/* ==============================
   LOGOUT
============================== */

window.logoutUser = async function() {

    try {

        await signOut(auth);

        const pages = [
            "dashboardPage",
            "profilePage",
            "attendancePage",
            "teacherDashboard",
            "teacherAttendancePage"
        ];

        pages.forEach(id => hide(id));

        show("loginPage");

        $("email").value = "";
        $("password").value = "";

        selectedRole = "";
        teacherAttendanceData = {};

        $("selectedRole").textContent = "Select your role";

        console.log("Logged out successfully");

    }

    catch (error) {
        console.error("Logout Error:", error);
    }
};


/* ==============================
   STUDENT ATTENDANCE
============================== */

window.openAttendance = async function() {

    hide("dashboardPage");
    hide("profilePage");
    show("attendancePage");

    const user = auth.currentUser;

    if (!user) {

        $("attendanceMessage").textContent = "Please login again.";

        return;
    }

    try {

        console.log("Attendance UID:", user.uid);

        const attendanceRef = doc(
            db,
            "attendance",
            user.uid
        );

        const attendanceSnap = await getDoc(attendanceRef);

        if (!attendanceSnap.exists()) {

            $("attendanceMessage").textContent =
                "Attendance record not found.";

            return;
        }

        const data = attendanceSnap.data();

        const totalDays = Number(data.totaldays || 0);
        const presentDays = Number(data.presentdays || 0);
        const absentDays = Number(data.absentdays || 0);

        let percentage = 0;

        if (totalDays > 0) {
            percentage = (presentDays / totalDays) * 100;
        }

        $("totaldays").textContent = totalDays;
        $("presentDays").textContent = presentDays;
        $("absentDays").textContent = absentDays;

        $("attendancePercentage").textContent =
            percentage.toFixed(1) + "%";

        if (percentage >= 75) {

            $("attendanceMessage").textContent =
                "Your attendance is good. Keep it up!";

        } else {

            $("attendanceMessage").textContent =
                "Your attendance is below 75%. Try to attend school regularly.";
        }

    }

    catch (error) {

        console.error("Attendance Error:", error);

        $("attendanceMessage").textContent =
            "Error loading attendance.";
    }
};


/* ==============================
   CLOSE STUDENT ATTENDANCE
============================== */

window.closeAttendance = function() {

    hide("attendancePage");
    show("dashboardPage");
};


/* =========================================================
   TEACHER ATTENDANCE
========================================================= */


/* ==============================
   OPEN TEACHER ATTENDANCE
============================== */

window.openTeacherAttendance = async function() {

    hide("teacherDashboard");
    show("teacherAttendancePage");

    const dateInput = $("attendanceDate");

    if (!dateInput.value) {

        const today = new Date();

        const year = today.getFullYear();

        const month = String(
            today.getMonth() + 1
        ).padStart(2, "0");

        const day = String(
            today.getDate()
        ).padStart(2, "0");

        dateInput.value = `${year}-${month}-${day}`;
    }

    await loadTeacherStudents();
};


/* ==============================
   LOAD TEACHER STUDENTS
============================== */

async function loadTeacherStudents() {

    const list = $("studentAttendanceList");

    if (!list) {
        console.error("studentAttendanceList element not found.");
        return;
    }

    list.innerHTML = "<p>Loading students...</p>";

    teacherAttendanceData = {};

    try {

        const selectedClass = $("teacherClass").value;

        const selectedSection = $("teacherSection").value;

        const selected = normalizeClassAndSection(
            selectedClass,
            selectedSection
        );

        console.log("Selected class:", selected);
        console.log("Original dropdown values:", selectedClass, selectedSection);

        // GET ALL USERS FROM FIRESTORE

        const usersSnapshot = await getDocs(
            collection(db, "user")
        );

        let students = [];

        console.log("Total user documents:", usersSnapshot.size);

        usersSnapshot.forEach((studentDoc) => {

            const data = studentDoc.data();

            const role = normalizeRole(data.role);

            const student = normalizeClassAndSection(
                data.class,
                data.section
            );

            console.log("Checking student:", {
                uid: studentDoc.id,
                name: data.name,
                role: role,
                originalClass: data.class,
                originalSection: data.section,
                normalizedClass: student.className,
                normalizedSection: student.sectionName
            });

            // Only student accounts
            if (role !== "student") {
                return;
            }

            // Match class and section
            const classMatches =
                student.className === selected.className;

            const sectionMatches =
                student.sectionName === selected.sectionName;

            if (classMatches && sectionMatches) {

                students.push({

                    uid: studentDoc.id,

                    name: data.name || "Unnamed Student",

                    rollNo: data.rollNo || ""

                });
            }

        });


        // SORT BY ROLL NUMBER

        students.sort((a, b) => {

            return String(a.rollNo).localeCompare(
                String(b.rollNo),
                undefined,
                { numeric: true }
            );

        });


        console.log("Matching students:", students);


        // NO STUDENTS FOUND

        if (students.length === 0) {

            list.innerHTML = `

                <div class="student-attendance-row">

                    <span>

                        No students found for Class
                        ${selected.className}-${selected.sectionName}.

                        <br><br>

                        <small>
                            Check browser Console (F12)
                            for student class and section values.
                        </small>

                    </span>

                </div>

            `;

            return;
        }


        // CREATE STUDENT ROWS

        list.innerHTML = "";

        students.forEach((student) => {

            teacherAttendanceData[student.uid] = {

                name: student.name,

                rollNo: student.rollNo,

                status: "Present"

            };

            const row = document.createElement("div");

            row.className = "student-attendance-row";


            const studentInfo = document.createElement("div");

            const studentName = document.createElement("strong");

            studentName.textContent = student.name;

            const rollNumber = document.createElement("small");

            rollNumber.textContent =
                "Roll No: " + (student.rollNo || "N/A");

            studentInfo.appendChild(studentName);
            studentInfo.appendChild(document.createElement("br"));
            studentInfo.appendChild(rollNumber);


            const buttons = document.createElement("div");

            buttons.className = "attendance-buttons";


            const presentButton = document.createElement("button");

            presentButton.className = "present-btn";

            presentButton.textContent = "✓ Present";

            presentButton.addEventListener("click", () => {

                window.markStudentAttendance(
                    student.uid,
                    "Present"
                );

            });


            const absentButton = document.createElement("button");

            absentButton.className = "absent-btn";

            absentButton.textContent = "✗ Absent";

            absentButton.addEventListener("click", () => {

                window.markStudentAttendance(
                    student.uid,
                    "Absent"
                );

            });


            presentButton.id = `present-${student.uid}`;

            absentButton.id = `absent-${student.uid}`;


            buttons.appendChild(presentButton);
            buttons.appendChild(absentButton);

            row.appendChild(studentInfo);
            row.appendChild(buttons);

            list.appendChild(row);


            updateAttendanceButton(
                student.uid,
                "Present"
            );

        });


        console.log(
            "Students loaded successfully:",
            students.length
        );

    }

    catch (error) {

        console.error("Error loading students:", error);

        list.innerHTML = `
            <div class="student-attendance-row">
                <span style="color:#f87171;">
                    Error loading students: ${error.message}
                </span>
            </div>
        `;
    }
}


/* ==============================
   MARK ATTENDANCE
============================== */

window.markStudentAttendance = function(uid, status) {

    if (teacherAttendanceData[uid]) {

        teacherAttendanceData[uid].status = status;

    }

    updateAttendanceButton(uid, status);
};


/* ==============================
   UPDATE BUTTON
============================== */

function updateAttendanceButton(uid, status) {

    const presentButton = $(`present-${uid}`);

    const absentButton = $(`absent-${uid}`);

    if (!presentButton || !absentButton) {
        return;
    }

    presentButton.style.opacity = "0.5";
    absentButton.style.opacity = "0.5";

    if (status === "Present") {

        presentButton.style.opacity = "1";

    } else {

        absentButton.style.opacity = "1";

    }
}


/* ==============================
   SAVE TEACHER ATTENDANCE
============================== */

window.saveTeacherAttendance = async function() {

    const message = $("teacherAttendanceMessage");

    const date = $("attendanceDate").value;

    const selectedClass = $("teacherClass").value;

    const selectedSection = $("teacherSection").value;

    if (!date) {

        message.textContent =
            "Please select attendance date.";

        return;
    }

    const studentUIDs = Object.keys(
        teacherAttendanceData
    );

    if (studentUIDs.length === 0) {

        message.textContent =
            "No students available to save.";

        return;
    }

    message.textContent = "Saving attendance...";

    try {

        const teacher = auth.currentUser;

        if (!teacher) {

            message.textContent =
                "Teacher is not logged in.";

            return;
        }

        let savedCount = 0;

        for (const studentUid of studentUIDs) {

            const student =
                teacherAttendanceData[studentUid];

            const recordId = `${date}_${studentUid}`;

            const recordRef = doc(
                db,
                "attendanceRecords",
                recordId
            );

            const oldRecord = await getDoc(recordRef);

            const newStatus = student.status;


            // NEW RECORD

            if (!oldRecord.exists()) {

                await setDoc(recordRef, {

                    studentUid: studentUid,

                    studentName: student.name,

                    rollNo: student.rollNo,

                    class: selectedClass,

                    section: selectedSection,

                    date: date,

                    status: newStatus,

                    markedBy: teacher.uid

                });


                // UPDATE STUDENT SUMMARY

                const summaryRef = doc(
                    db,
                    "attendance",
                    studentUid
                );

                const summarySnap = await getDoc(summaryRef);

                let totalDays = 0;
                let presentDays = 0;
                let absentDays = 0;

                if (summarySnap.exists()) {

                    const summary = summarySnap.data();

                    totalDays = Number(summary.totaldays || 0);

                    presentDays = Number(summary.presentdays || 0);

                    absentDays = Number(summary.absentdays || 0);

                }

                totalDays++;

                if (newStatus === "Present") {

                    presentDays++;

                } else {

                    absentDays++;

                }

                await setDoc(summaryRef, {

                    totaldays: totalDays,

                    presentdays: presentDays,

                    absentdays: absentDays

                }, {
                    merge: true
                });

            }


            // EXISTING RECORD

            else {

                const oldData = oldRecord.data();

                const oldStatus = oldData.status;

                if (oldStatus !== newStatus) {

                    await setDoc(recordRef, {

                        studentUid: studentUid,

                        studentName: student.name,

                        rollNo: student.rollNo,

                        class: selectedClass,

                        section: selectedSection,

                        date: date,

                        status: newStatus,

                        markedBy: teacher.uid

                    }, {
                        merge: true
                    });


                    const summaryRef = doc(
                        db,
                        "attendance",
                        studentUid
                    );

                    const summarySnap = await getDoc(summaryRef);

                    if (summarySnap.exists()) {

                        const summary = summarySnap.data();

                        let presentDays = Number(
                            summary.presentdays || 0
                        );

                        let absentDays = Number(
                            summary.absentdays || 0
                        );

                        if (oldStatus === "Present") {
                            presentDays--;
                        } else if (oldStatus === "Absent") {
                            absentDays--;
                        }

                        if (newStatus === "Present") {
                            presentDays++;
                        } else {
                            absentDays++;
                        }

                        await setDoc(summaryRef, {

                            presentdays: Math.max(0, presentDays),

                            absentdays: Math.max(0, absentDays)

                        }, {
                            merge: true
                        });

                    }

                }

            }

            savedCount++;
        }


        message.textContent =
            `Attendance saved successfully for ${savedCount} student(s).`;

        console.log("Attendance saved:", savedCount);

    }

    catch (error) {

        console.error("Save attendance error:", error);

        message.textContent =
            "Error saving attendance: " + error.message;
    }

};


/* ==============================
   CLOSE TEACHER ATTENDANCE
============================== */

window.closeTeacherAttendance = function() {

    hide("teacherAttendancePage");
    show("teacherDashboard");

};


/* ==============================
   CLASS / SECTION CHANGE
============================== */

document.addEventListener("DOMContentLoaded", function() {

    const classSelect = $("teacherClass");

    const sectionSelect = $("teacherSection");

    if (classSelect) {

        classSelect.addEventListener(
            "change",
            loadTeacherStudents
        );

    }

    if (sectionSelect) {

        sectionSelect.addEventListener(
            "change",
            loadTeacherStudents
        );

    }

});