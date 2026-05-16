/* =========================================
   API BRIDGE - FULL FEATURE SET
   ========================================= */

// USE THIS FOR WINDOWS/LOCALHOST TESTING:
// const API_BASE = "http://127.0.0.1:5000";

// USE THIS FOR LINUX/LAN TESTING:
const API_BASE = "http://192.168.0.105:5000"; 

const api = {
    // --- AUTH ---
    async register(fullName, email, password) {
        try {
            const res = await fetch(`${API_BASE}/api/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ full_name: fullName, email, password })
            });
            return await res.json();
        } catch (e) { return { error: "Server Offline" }; }
    },

    async login(email, password) {
        try {
            const res = await fetch(`${API_BASE}/api/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            const data = await res.json();
            if (res.ok) localStorage.setItem('voip_user', JSON.stringify(data.user));
            return data;
        } catch (e) { return { error: "Server Offline" }; }
    },

    // --- CONTACTS ---
    async addContact(targetUid, nickname) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return { error: "Auth Error" };
        try {
            const res = await fetch(`${API_BASE}/api/contacts/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, target_uid: targetUid, nickname: nickname })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async getContacts() {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return [];
        try {
            const res = await fetch(`${API_BASE}/api/contacts/${user.id}`);
            return await res.json();
        } catch (e) { return []; }
    },

    // --- CALL HISTORY (NEW) ---
    async getCallHistory() {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return [];
        try {
            const res = await fetch(`${API_BASE}/api/calls/history/${user.sip_uid}`);
            return await res.json();
        } catch (e) { return []; }
    },

    async logCall(caller, callee, status, duration) {
        try {
            await fetch(`${API_BASE}/api/calls/log`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ caller_uid: caller, callee_uid: callee, status, duration })
            });
        } catch (e) { console.error("Failed to log call", e); }
    },

    // --- GROUPS (NEW) ---
    async createGroup(name) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return { error: "Auth Error" };
        try {
            const res = await fetch(`${API_BASE}/api/groups/create`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, group_name: name })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async getMyGroups() {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return [];
        try {
            const res = await fetch(`${API_BASE}/api/groups/${user.sip_uid}`);
            return await res.json();
        } catch (e) { return []; }
    },


    // --- GROUPS EXTENDED ---
    async joinGroup(groupUid) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        try {
            const res = await fetch(`${API_BASE}/api/groups/join`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, group_uid: groupUid })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async getGroupDetails(groupUid) {
        try {
            const res = await fetch(`${API_BASE}/api/groups/details/${groupUid}`);
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async addGroupMember(groupUid, targetUid) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        try {
            const res = await fetch(`${API_BASE}/api/groups/member/add`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requester_uid: user.sip_uid, group_uid: groupUid, target_uid: targetUid })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async removeGroupMember(groupUid, targetUid) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        try {
            const res = await fetch(`${API_BASE}/api/groups/member/remove`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requester_uid: user.sip_uid, group_uid: groupUid, target_uid: targetUid })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async updateGroup(groupUid, newName) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        try {
            const res = await fetch(`${API_BASE}/api/groups/update`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requester_uid: user.sip_uid, group_uid: groupUid, group_name: newName })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    async deleteGroup(groupUid) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        try {
            const res = await fetch(`${API_BASE}/api/groups/delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requester_uid: user.sip_uid, group_uid: groupUid })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    },

    // --- SETTINGS (NEW) ---
    async updateSettings(privacyMode) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return;
        try {
            await fetch(`${API_BASE}/api/settings/update`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: user.id, privacy_mode: privacyMode, status_message: 'Available' })
            });
            // Update local storage
            user.privacy_mode = privacyMode;
            localStorage.setItem('voip_user', JSON.stringify(user));
        } catch (e) { console.error(e); }
    },

    // --- SECURITY ---
    async changePassword(currentPass, newPass) {
        const user = JSON.parse(localStorage.getItem('voip_user'));
        if (!user) return { error: "Auth Error" };
        try {
            const res = await fetch(`${API_BASE}/api/settings/password`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    user_id: user.id, 
                    current_password: currentPass,
                    new_password: newPass
                })
            });
            return await res.json();
        } catch (e) { return { error: "Network Error" }; }
    }

};