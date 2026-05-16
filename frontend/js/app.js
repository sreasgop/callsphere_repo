/* =========================================
                APP LOGIC 
   ========================================= */

// --- STATE MANAGEMENT ---
const state = {
    user: null,
    contacts: [],
    recents: [],
    groups: [],
    currentGroupUid: null, // For Admin Panel
    activeCallStartTime: null
};

// --- GLOBAL UI HELPERS (Defined First) ---

// 1. Modal Helper (Prevents Dark Screen/Freezing)
function getModal(id) {
    const el = document.getElementById(id);
    if (!el) {
        console.error(`Modal ID '${id}' not found in HTML`);
        return null;
    }
    let instance = bootstrap.Modal.getInstance(el);
    if (!instance) {
        instance = new bootstrap.Modal(el, {
            backdrop: 'static',
            keyboard: true
        });
    }
    return instance;
}

// 2. Auth Toggle
window.toggleAuth = function (view) {
    const loginForm = document.getElementById('form-login');
    const regForm = document.getElementById('form-register');

    if (!loginForm || !regForm) return;
    if (view === 'register') {
        loginForm.parentElement.style.display = 'block'; // Ensure container is visible
        loginForm.style.display = 'none';
        regForm.style.display = 'block';
    } else {
        regForm.style.display = 'none';
        loginForm.style.display = 'block';
    }
};

// 3. Copy Functions (HTTP Safe)
function safeCopy(text, elementId) {
    const copyLogic = (t) => {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(t);
        } else {
            // Fallback
            let textArea = document.createElement("textarea");
            textArea.value = t;
            textArea.style.position = "fixed";
            textArea.style.left = "-9999px";
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            return new Promise((res, rej) => {
                document.execCommand('copy') ? res() : rej();
                textArea.remove();
            });
        }
    };

    copyLogic(text).then(() => {
        const el = document.getElementById(elementId);
        if (el) {
            const original = el.innerText;
            el.innerText = "Copied!";
            el.classList.add('text-success');
            setTimeout(() => {
                el.innerText = original;
                el.classList.remove('text-success');
            }, 1500);
        }
    }).catch(err => console.error("Copy failed", err));
}

window.copyUid = function () {
    const uid = document.getElementById('display-uid').innerText;
    safeCopy(uid, 'display-uid'); // Visual feedback on the ID span
};

window.copyGroupUid = function () {
    let text = document.getElementById('manage-group-uid').innerText;
    text = text.replace("ID: ", "").trim();
    safeCopy(text, 'manage-group-uid');
};

// --- DIALER FUNCTIONS ---

window.dialKey = function (k) {
    const input = document.getElementById('dial-input');
    if (input) {
        input.value += k;
        updateSuggestions(input.value);
    }
};

window.backspaceDial = function () {
    const input = document.getElementById('dial-input');
    if (input && input.value.length > 0) {
        input.value = input.value.slice(0, -1);
        updateSuggestions(input.value);
    }
};

window.clearDial = function () {
    const input = document.getElementById('dial-input');
    if (input) {
        input.value = '';
        updateSuggestions('');
    }
};

window.initiateManualCall = function () {
    const uid = document.getElementById('dial-input').value;
    if (uid.length > 2) {
        startCall(uid, "Unknown");
        console.log("Initiated Call.");
    }
};

function updateSuggestions(query) {
    const container = document.getElementById('dialer-suggestions');
    if (!query || query.length < 2) {
        container.style.display = 'none';
        return;
    }
    const matches = state.contacts.filter(c => c.contact_uid.startsWith(query));
    if (matches.length > 0) {
        container.innerHTML = matches.map(c => `
            <div class="suggestion-item" onclick="fillDialer('${c.contact_uid}')">
                <span>${c.contact_name}</span>
                <span class="text-muted">${c.contact_uid}</span>
            </div>
        `).join('');
        container.style.display = 'block';
    } else {
        container.style.display = 'none';
    }
}

window.fillDialer = function (uid) {
    document.getElementById('dial-input').value = uid;
    document.getElementById('dialer-suggestions').style.display = 'none';
};

// --- TAB SWITCHING ---
window.switchTab = function (tabName) {
    document.querySelectorAll('.tab-view').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach(el => el.classList.remove('active'));

    const target = document.getElementById(`tab-${tabName}`);
    if (target) target.classList.add('active');

    if (event && event.currentTarget) event.currentTarget.classList.add('active');
};

// --- GROUP MODAL OPENERS ---
window.openCreateGroupModal = function () {
    getModal('createGroupModal').show();
};

window.openJoinModal = function () {
    getModal('joinGroupModal').show();
};

// --- GROUP LOGIC (CREATE & JOIN) ---
window.createGroup = async function () {
    const nameEl = document.getElementById('input-group-name');
    if (!nameEl || !nameEl.value) {
        Swal.fire('Error', 'Please enter a group name', 'warning');
        return;
    }

    const res = await api.createGroup(nameEl.value);
    if (res.success) {
        getModal('createGroupModal').hide();
        Swal.fire('Created', `Group ID: ${res.group_uid}`, 'success');
        refreshGroups();
        nameEl.value = '';
    } else {
        Swal.fire('Error', res.error, 'error');
    }
};

window.joinGroup = async function () {
    const gid = document.getElementById('input-join-gid').value;
    if (!gid) return;

    const res = await api.joinGroup(gid);
    if (res.success) {
        getModal('joinGroupModal').hide();
        Swal.fire('Joined', 'You are now a member', 'success');
        refreshGroups();
    } else {
        Swal.fire('Error', res.error, 'error');
    }
};

// --- GROUP MANAGEMENT (ADMIN PANEL) ---
window.manageGroup = async function (groupUid) {
    const res = await api.getGroupDetails(groupUid);
    if (res.error) return Swal.fire('Error', 'Could not load details', 'error');

    const group = res.group;
    const members = res.members;
    const myUid = state.user.sip_uid;

    // 1. Populate Header
    document.getElementById('manage-group-name').innerText = group.group_name;
    document.getElementById('manage-group-uid').innerText = `ID: ${group.group_uid}`;

    // Safety check for member count element
    const countEl = document.getElementById('member-count');
    if (countEl) countEl.innerText = members.length;

    state.currentGroupUid = group.group_uid;

    // 2. Check Admin Role
    const myRecord = members.find(m => m.user_uid === myUid);
    const isAdmin = myRecord && myRecord.role === 'admin';

    const adminPanel = document.getElementById('admin-controls');
    if (isAdmin) {
        adminPanel.style.display = 'block';
        document.getElementById('edit-group-name').value = group.group_name;

        // Populate Contacts Dropdown
        const select = document.getElementById('group-add-contact-select');
        select.innerHTML = '<option value="">Select from Contacts...</option>';

        // Filter: Contacts who are NOT already in the group
        const nonMembers = state.contacts.filter(c =>
            !members.some(m => m.user_uid === c.contact_uid)
        );

        nonMembers.forEach(c => {
            select.innerHTML += `<option value="${c.contact_uid}">${c.contact_name} (${c.contact_uid})</option>`;
        });

    } else {
        adminPanel.style.display = 'none';
    }

    // 3. Render Member List
    const list = document.getElementById('group-members-list');
    list.innerHTML = '';

    members.forEach(m => {
        const isMe = m.user_uid === myUid;
        let actions = '';

        if (isAdmin && !isMe) {
            actions = `<button class="btn btn-sm btn-outline-danger ms-2" onclick="removeMember('${m.user_uid}')">Remove</button>`;
        } else if (isMe) {
            actions = `<span class="badge bg-secondary">You</span>`;
        }

        const roleBadge = m.role === 'admin' ? '<i class="bi bi-star-fill text-warning me-1"></i>' : '';

        list.innerHTML += `
            <div class="d-flex justify-content-between align-items-center p-2 border-bottom border-secondary">
                <div>
                    <div class="fw-bold text-white">${roleBadge}${m.full_name || 'Unknown'}</div>
                    <div class="small text-muted">${m.user_uid}</div>
                </div>
                <div>${actions}</div>
            </div>
        `;
    });

    getModal('groupManageModal').show();
};

// Admin Actions
window.renameGroup = async function () {
    const newName = document.getElementById('edit-group-name').value;
    const res = await api.updateGroup(state.currentGroupUid, newName);
    if (res.success) {
        Swal.fire('Updated', 'Group name changed', 'success');
        refreshGroups();
        document.getElementById('manage-group-name').innerText = newName;
    }
};

window.deleteGroup = async function () {
    // 1. Confirm Intent
    const result = await Swal.fire({
        title: 'Delete Group?',
        text: "This action cannot be undone. All members will be removed.",
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ff7675', // Red
        cancelButtonColor: '#636e72',  // Grey
        confirmButtonText: 'Yes, delete it!',
        background: '#1a1d21',         // Match Theme
        color: '#fff'
    });

    if (!result.isConfirmed) return;

    // 2. Call API
    // state.currentGroupUid was set when we opened the modal
    const res = await api.deleteGroup(state.currentGroupUid);

    if (res.success) {
        // 3. Close Modal & Refresh
        getModal('groupManageModal').hide();
        Swal.fire('Deleted!', 'The group has been dissolved.', 'success');
        refreshGroups();
    } else {
        Swal.fire('Error', res.error, 'error');
    }
};

window.addMemberToGroup = async function () {
    const selectVal = document.getElementById('group-add-contact-select').value;
    const inputVal = document.getElementById('add-member-uid').value;

    const targetUid = selectVal || inputVal; // Prioritize dropdown

    if (!targetUid) {
        Swal.fire('Warning', 'Please select a contact or enter a UID', 'warning');
        return;
    }

    const res = await api.addGroupMember(state.currentGroupUid, targetUid);
    if (res.success) {
        Swal.fire('Added', 'User added to group', 'success');
        document.getElementById('add-member-uid').value = '';
        window.manageGroup(state.currentGroupUid); // Reload modal
    } else {
        Swal.fire('Error', res.error, 'error');
    }
};

window.removeMember = async function (targetUid) {
    const res = await api.removeGroupMember(state.currentGroupUid, targetUid);
    if (res.success) {
        window.manageGroup(state.currentGroupUid); // Reload modal
    }
};


// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    checkSession();

    // Auth Handlers
    const loginForm = document.getElementById('form-login');
    if (loginForm) {
        loginForm.onsubmit = async (e) => {
            e.preventDefault();
            const res = await api.login(document.getElementById('login-email').value, document.getElementById('login-pass').value);
            if (res.success) loadDashboard(res.user);
            else Swal.fire('Error', 'Invalid credentials', 'error');
        };
    }

    const regForm = document.getElementById('form-register');
    if (regForm) {
        regForm.onsubmit = async (e) => {
            e.preventDefault();
            const res = await api.register(document.getElementById('reg-name').value, document.getElementById('reg-email').value, document.getElementById('reg-pass').value);
            if (res.uid) {
                Swal.fire('Success', `UID: ${res.uid}`, 'success');
                toggleAuth('login');
            } else Swal.fire('Error', res.error, 'error');
        };
    }

    // Add Friend Handler
    const btnSaveFriend = document.getElementById('btn-save-friend');
    if (btnSaveFriend) {
        btnSaveFriend.onclick = async () => {
            const res = await api.addContact(document.getElementById('input-friend-uid').value, document.getElementById('input-friend-nick').value);
            if (res.success) {
                getModal('addFriendModal').hide();
                Swal.fire('Added', `Saved ${res.contact.name}`, 'success');
                refreshContacts();
            } else Swal.fire('Error', res.error, 'error');
        };
    }

    // Settings Handler
    const btnSaveSettings = document.getElementById('btn-save-settings');
    if (btnSaveSettings) {
        btnSaveSettings.onclick = async () => {
            // Privacy
            const selected = document.querySelector('input[name="privacyRadio"]:checked');
            if (selected) await api.updateSettings(selected.value);
            // Audio/Video
            const prefs = {
                volRing: document.getElementById('vol-ringtone').value,
                volCall: document.getElementById('vol-call').value,
                autoVideo: document.getElementById('vid-auto-start').checked,
                mirrorVideo: document.getElementById('vid-mirror').checked
            };
            localStorage.setItem('callsphere_prefs', JSON.stringify(prefs));
            Swal.fire('Saved', 'Preferences updated.', 'success');
        };
    }

    // Password Change Handler
    const btnChangePass = document.getElementById('btn-change-password');
    if (btnChangePass) {
        btnChangePass.onclick = async () => {
            const curr = document.getElementById('sec-current').value;
            const newP = document.getElementById('sec-new').value;
            const conf = document.getElementById('sec-confirm').value;

            if (!curr || !newP || !conf) return Swal.fire('Alert', 'Fill all fields', 'warning');
            if (newP !== conf) return Swal.fire('Error', 'Mismatch passwords', 'error');

            const res = await api.changePassword(curr, newP);
            if (res.success) {
                Swal.fire('Success', 'Password changed', 'success');
                document.getElementById('sec-current').value = '';
                document.getElementById('sec-new').value = '';
                document.getElementById('sec-confirm').value = '';
            } else Swal.fire('Error', res.error, 'error');
        };
    }

    // Logout
    const btnLogout = document.getElementById('btn-logout');
    if (btnLogout) btnLogout.onclick = () => {
        localStorage.removeItem('voip_user');
        location.reload();
    };

    // Keydown
    document.addEventListener('keydown', (e) => {
        const appView = document.getElementById('view-app');
        if (!appView || appView.style.display === 'none') return;
        if (/^[0-9*#]$/.test(e.key)) {
            dialKey(e.key);
            const btnId = `key-${e.key === '*' ? 'ast' : e.key === '#' ? 'hash' : e.key}`;
            const btn = document.getElementById(btnId);
            if (btn) { btn.classList.add('pressed'); setTimeout(() => btn.classList.remove('pressed'), 100); }
        }
        else if (e.key === 'Backspace') backspaceDial();
        else if (e.key === 'Enter') initiateManualCall();
    });
});

// --- CORE LOADER ---

function checkSession() {
    const saved = localStorage.getItem('voip_user');
    if (saved) {
        try { loadDashboard(JSON.parse(saved)); }
        catch (e) { localStorage.removeItem('voip_user'); }
    }
}

async function loadDashboard(user) {
    state.user = user;
    document.getElementById('view-auth').classList.remove('active');
    document.getElementById('view-auth').style.display = 'none';
    document.getElementById('view-app').style.display = 'flex';

    document.getElementById('display-name').innerText = user.full_name;
    document.getElementById('display-uid').innerText = user.sip_uid;

    // Prefill settings
    if (user.privacy_mode) {
        const rad = document.querySelector(`input[name="privacyRadio"][value="${user.privacy_mode}"]`);
        if (rad) rad.checked = true;
    }
    const setUid = document.getElementById('settings-uid');
    if (setUid) setUid.innerText = user.sip_uid;
    const setEmail = document.getElementById('settings-email');
    if (setEmail) setEmail.innerText = user.email;

    // Load Local Prefs
    const prefs = JSON.parse(localStorage.getItem('callsphere_prefs'));
    if (prefs) {
        if (document.getElementById('vol-ringtone')) document.getElementById('vol-ringtone').value = prefs.volRing;
        if (document.getElementById('vid-auto-start')) document.getElementById('vid-auto-start').checked = prefs.autoVideo;
        if (document.getElementById('vid-mirror')) document.getElementById('vid-mirror').checked = prefs.mirrorVideo;
    }

    await Promise.all([refreshContacts(), refreshRecents(), refreshGroups()]);

    if (window.VoIP) VoIP.init(user);
}

// --- LIST RENDERERS ---

async function refreshContacts() {
    state.contacts = await api.getContacts();
    const list = document.getElementById('contact-list-ul');
    if (!list) return;
    list.innerHTML = state.contacts.length ? '' : '<div class="text-center text-muted mt-5">No contacts.</div>';

    state.contacts.forEach(c => {
        const name = c.contact_name || c.contact_uid;
        list.innerHTML += `
            <div class="list-item">
                <div class="item-info">
                    <div class="item-avatar">${name.charAt(0).toUpperCase()}</div>
                    <div class="item-text">
                        <h4>${name}</h4>
                        <p>${c.contact_uid}</p>
                    </div>
                </div>
                <button class="icon-btn" onclick="startCall('${c.contact_uid}', '${name}')">
                    <i class="bi bi-telephone-fill"></i>
                </button>
            </div>`;
    });
}

async function refreshRecents() {
    state.recents = await api.getCallHistory();
    filterRecents('all');
}

window.filterRecents = function (filter) {
    const list = document.getElementById('recents-list-ul');
    if (!list) return;

    document.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
    if (event && event.currentTarget) event.currentTarget.classList.add('active');

    const data = filter === 'missed'
        ? state.recents.filter(r => r.status === 'missed')
        : state.recents;

    list.innerHTML = data.length ? '' : '<div class="text-center text-muted mt-5">No history.</div>';

    data.forEach(r => {
        const isOutbound = r.direction === 'outbound';
        const icon = isOutbound ? '<i class="bi bi-arrow-up-right text-success"></i>' : '<i class="bi bi-arrow-down-left text-danger"></i>';
        const partner = isOutbound ? r.callee_uid : r.caller_uid;
        const date = new Date(r.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        list.innerHTML += `
            <div class="list-item">
                <div class="item-info">
                    <div class="item-avatar"><i class="bi bi-clock"></i></div>
                    <div class="item-text">
                        <h4>${partner}</h4>
                        <p class="small text-muted">${icon} ${r.status} • ${date}</p>
                    </div>
                </div>
                <button class="icon-btn" onclick="startCall('${partner}', 'Unknown')">
                    <i class="bi bi-telephone-fill"></i>
                </button>
            </div>`;
    });
};

async function refreshGroups() {
    state.groups = await api.getMyGroups();
    const list = document.getElementById('group-list-ul');
    if (!list) return;
    list.innerHTML = state.groups.length ? '' : '<div class="text-center text-muted mt-5">No groups.</div>';

    state.groups.forEach(g => {
        list.innerHTML += `
            <div class="list-item" style="cursor: pointer;" onclick="manageGroup('${g.group_uid}')">
                <div class="item-info">
                    <div class="item-avatar" style="border-radius:12px"><i class="bi bi-people-fill"></i></div>
                    <div class="item-text">
                        <h4>${g.group_name}</h4>
                        <p>ID: ${g.group_uid}</p>
                    </div>
                </div>
                <button class="icon-btn" onclick="event.stopPropagation(); startCall('${g.group_uid}', '${g.group_name}')">
                    <i class="bi bi-telephone-fill"></i>
                </button>
            </div>`;
    });
}

// --- CALL GLUE ---
window.startCall = function (uid, name) {
    // This dummy audio play "unlocks" the browser's audio engine
    const rv = document.getElementById('remote-video');
    rv.play().catch(() => { });

    document.getElementById('state-incall').style.display = 'flex';
    document.getElementById('call-partner').innerText = name || uid;
    state.activeCallStartTime = new Date();
    if (window.VoIP) {
        VoIP.call(uid);
        console.log("Start Call function ran!");
    };
};

// window.endCall = function() {
//     if(window.VoIP) VoIP.terminate();
//     document.getElementById('state-incall').style.display = 'none';

//     // Log duration
//     const duration = state.activeCallStartTime ? Math.round((new Date() - state.activeCallStartTime) / 1000) : 0;
//     const partner = document.getElementById('call-partner').innerText;
//     // Basic log assumption
//     if(state.user) api.logCall(state.user.sip_uid, partner, 'completed', duration);
//     state.activeCallStartTime = null;

//     setTimeout(refreshRecents, 1000);
// };

// window.endCall = function() {
//     console.log("APP: Cleaning up UI and Session...");

//     // 1. Force the overlay to hide FIRST so the UI doesn't freeze
//     const overlay = document.getElementById('state-incall');
//     if (overlay) overlay.style.display = 'none';

//     // 2. Wrap the VoIP termination in a try-catch so errors don't stop the script
//     try {
//         if (window.VoIP) {
//             VoIP.terminate();
//         }
//     } catch (e) {
//         console.warn("VoIP termination ignored (Session already dead)");
//     }

//     state.activeCallStartTime = null;
//     setTimeout(refreshRecents, 1000);
// };

// window.endCall = function() {
//     console.log("APP: Cleaning up UI, Session, and Timer...");

//     // 1. Force the overlay to hide FIRST so the UI doesn't freeze
//     const overlay = document.getElementById('state-incall');
//     if (overlay) overlay.style.display = 'none';

//     // 2. NEW: Stop the Call Timer
//     if (window.stopCallTimer) {
//         window.stopCallTimer();
//     }

//     // 3. Wrap the VoIP termination in a try-catch so errors don't stop the script
//     try {
//         if (window.VoIP) {
//             VoIP.terminate();
//         }
//     } catch (e) {
//         console.warn("VoIP termination ignored (Session already dead)");
//     }

//     state.activeCallStartTime = null;

//     // 4. Refresh logs (Small delay to allow the DB to write the log)
//     setTimeout(refreshRecents, 1000);
// };

window.endCall = function () {
    console.log("APP: Global EndCall Triggered");

    // 1. Immediately hide the UI so the user can't click it again
    const overlay = document.getElementById('state-incall');
    if (overlay && overlay.style.display !== 'none') {
        overlay.style.display = 'none';
    }

    if (window.stopCallTimer) window.stopCallTimer();

    // 2. Safely tell the engine to terminate
    if (window.VoIP) {
        // We call the engine's cleanup
        window.VoIP.terminate();
    }

    // 3. Log the call only once
    if (state.activeCallStartTime) {
        const duration = Math.round((new Date() - state.activeCallStartTime) / 1000);
        const partner = document.getElementById('call-partner').innerText;
        api.logCall(state.user.sip_uid, partner, 'completed', duration);
        state.activeCallStartTime = null;
    }

    setTimeout(refreshRecents, 1000);
};

window.showCallScreen = function (name) {
    document.getElementById('state-incall').style.display = 'flex';
    document.getElementById('call-partner').innerText = name;
    state.activeCallStartTime = new Date();
};

// --- TIMER GLOBAL STATE ---
let callTimerInterval = null;

window.startCallTimer = function () {
    console.log("UI: Call confirmed. Starting timer...");
    const timerEl = document.getElementById('call-timer');
    if (!timerEl) return;

    let totalSeconds = 0;

    // Reset UI just in case
    timerEl.innerText = "00:00";

    // Clear any previous interval to avoid "double-ticking"
    if (callTimerInterval) clearInterval(callTimerInterval);

    callTimerInterval = setInterval(() => {
        totalSeconds++;
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;

        // Format as 00:00 string
        const display =
            `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

        timerEl.innerText = display;
    }, 1000);
};

window.stopCallTimer = function () {
    console.log("UI: Stopping timer.");
    if (callTimerInterval) {
        clearInterval(callTimerInterval);
        callTimerInterval = null;
    }
    const timerEl = document.getElementById('call-timer');
    if (timerEl) timerEl.innerText = "00:00";
};