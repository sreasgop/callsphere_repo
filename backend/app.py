from flask import Flask, request, jsonify
from flask_cors import CORS
from flask_socketio import SocketIO, emit, join_room
# from pyOpenSSL import ssl_context
import mysql.connector
import random
import os

app = Flask(__name__)
app.config['SECRET_KEY'] = 'callsphere_secret_event_key'
# Allow CORS for both REST and Sockets
# CORS(app, resources={r"/*": {"origins": "*"}})
CORS(app, resources={r"/api/*": {"origins": "*"}}, supports_credentials=True)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='eventlet')

# --- DATABASE CONFIGURATION ---
DB_CONFIG = {
    'host': '127.0.0.1', 
    'user': 'root',
    'password': '',
    'database': 'voip_app'
}

def get_db_connection():
    try:
        conn = mysql.connector.connect(**DB_CONFIG)
        return conn
    except mysql.connector.Error as err:
        print(f"Error connecting to DB: {err}")
        return None

# --- MEMORY REGISTRY ---
# Maps UID (10-digit) -> SocketID
# Format: { "4839201745": "abc-123-socket-id" }
online_users = {}

# --- UTILITIES ---
def generate_uid():
    return str(random.randint(1000000000, 9999999999))


def generate_group_uid():
    """Generates a Group UID starting with 9 (to distinguish from users)"""
    return str(random.randint(9000000000, 9999999999))

# ==========================================
# 1. SIGNALING HANDLERS (The WebRTC Engine)
# ==========================================

@socketio.on('connect')
def handle_connect():
    print(f"Client connected: {request.sid}")

@socketio.on('register-id')
def on_register(data):
    """Maps the user's 10-digit UID to their current socket session"""
    uid = data.get('uid')
    if uid:
        online_users[uid] = request.sid
        print(f"User {uid} is now online at socket {request.sid}")
        emit('registration-success', {'status': 'online'})

@socketio.on('make-offer')
def handle_offer(data):
    """Relays WebRTC Offer from Caller to Callee"""
    target_uid = data.get('targetUid')
    offer = data.get('offer')
    caller_uid = data.get('callerUid')
    
    if target_uid in online_users:
        target_sid = online_users[target_uid]
        print(f"Relaying offer from {caller_uid} to {target_uid}")
        emit('incoming-call', {'offer': offer, 'from': caller_uid}, room=target_sid)
    else:
        emit('call-error', {'message': 'User is offline'}, room=request.sid)

@socketio.on('make-answer')
def handle_answer(data):
    """Relays WebRTC Answer from Callee back to Caller"""
    target_uid = data.get('targetUid')
    answer = data.get('answer')
    
    if target_uid in online_users:
        target_sid = online_users[target_uid]
        emit('call-answered', {'answer': answer}, room=target_sid)

@socketio.on('send-ice')
def handle_ice(data):
    """Relays ICE Candidates (the networking path) between peers"""
    target_uid = data.get('targetUid')
    candidate = data.get('candidate')
    
    if target_uid in online_users:
        target_sid = online_users[target_uid]
        emit('remote-ice-candidate', {'candidate': candidate}, room=target_sid)

@socketio.on('disconnect')
def handle_disconnect():
    """Cleanup mapping on disconnect"""
    for uid, sid in list(online_users.items()):
        if sid == request.sid:
            del online_users[uid]
            print(f"User {uid} went offline.")
            break

@socketio.on('end-call')
def handle_end_call(data):
    target_uid = data.get('targetUid')
    caller_uid = data.get('callerUid')
    
    # Send a message to the OTHER person to tell them to hang up
    if target_uid in online_users:
        print(f"User {caller_uid} ended call with {target_uid}")
        emit('call-ended', {'from': caller_uid}, room=online_users[target_uid])

# ==========================================
# 2. REST API ROUTES (Auth, Contacts, Groups)
# ==========================================

@app.route('/api/register', methods=['POST'])
def register():
    data = request.json
    full_name = data.get('full_name')
    email = data.get('email')
    password = data.get('password')

    conn = get_db_connection()
    if not conn: return jsonify({'error': 'Database Offline'}), 500
    cursor = conn.cursor(dictionary=True)

    try:
        cursor.execute("SELECT * FROM users WHERE email = %s", (email,))
        if cursor.fetchone():
            return jsonify({'error': 'Email already registered'}), 409

        new_uid = generate_uid()
        # Ensure UID uniqueness in DB
        while True:
            cursor.execute("SELECT sip_uid FROM users WHERE sip_uid = %s", (new_uid,))
            if not cursor.fetchone(): break
            new_uid = generate_uid()

        cursor.execute(
            "INSERT INTO users (full_name, email, password_hash, sip_uid) VALUES (%s, %s, %s, %s)",
            (full_name, email, password, new_uid)
        )
        conn.commit()
        
        # ASTERISK SYNC REMOVED - Direct return success
        return jsonify({'message': 'Success', 'uid': new_uid, 'full_name': full_name}), 201
    finally:
        cursor.close()
        conn.close()

@app.route('/api/login', methods=['POST'])
def login():
    # ... logic remains same as your original, stripped asterisk references ...
    data = request.json
    email = data.get('email')
    password = data.get('password')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        query = """
            SELECT id, full_name, email, sip_uid, avatar_color, status_message, privacy_mode
            FROM users WHERE email = %s AND password_hash = %s
        """
        cursor.execute(query, (email, password))
        user = cursor.fetchone()
        if user:
            # Check if user is already online elsewhere
            is_online = user['sip_uid'] in online_users
            return jsonify({'success': True, 'user': user, 'online': is_online}), 200
        return jsonify({'error': 'Invalid credentials'}), 401
    finally:
        cursor.close()
        conn.close()

# Note: All your other routes (Contacts, Groups, Call Logs) 
# remain exactly as they were in your file, as they don't depend on Asterisk.

# --- CONTACTS ROUTES ---

@app.route('/api/contacts/add', methods=['POST'])
def add_contact():
    data = request.json
    user_id = data.get('user_id')
    target_uid = data.get('target_uid')
    nickname = data.get('nickname', None) # Optional custom name

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)

    try:
        # 1. Verify Target Exists
        cursor.execute("SELECT full_name, id FROM users WHERE sip_uid = %s", (target_uid,))
        friend = cursor.fetchone()

        if not friend:
            return jsonify({'error': 'User ID not found'}), 404
        if int(friend['id']) == int(user_id):
             return jsonify({'error': 'Cannot add yourself'}), 400

        # 2. Check Duplicates
        cursor.execute("SELECT * FROM contacts WHERE user_id = %s AND contact_uid = %s", (user_id, target_uid))
        if cursor.fetchone():
            return jsonify({'error': 'Contact already in list'}), 409

        # 3. Add Contact (Use Nickname if provided, else real name)
        final_name = nickname if nickname else friend['full_name']
        cursor.execute(
            "INSERT INTO contacts (user_id, contact_uid, contact_name) VALUES (%s, %s, %s)",
            (user_id, target_uid, final_name)
        )
        conn.commit()
        return jsonify({'success': True, 'contact': {'name': final_name, 'uid': target_uid}}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/contacts/<user_id>', methods=['GET'])
def get_contacts(user_id):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT contact_uid, contact_name, is_favorite FROM contacts WHERE user_id = %s ORDER BY is_favorite DESC, contact_name ASC", (user_id,))
        contacts = cursor.fetchall()
        return jsonify(contacts), 200
    finally:
        cursor.close()
        conn.close()

# --- CALL HISTORY ROUTES (NEW) ---

@app.route('/api/calls/log', methods=['POST'])
def log_call():
    # Frontend calls this when a call ends
    data = request.json
    caller = data.get('caller_uid')
    callee = data.get('callee_uid')
    status = data.get('status') # 'completed', 'missed', 'rejected'
    duration = data.get('duration', 0)

    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "INSERT INTO call_logs (caller_uid, callee_uid, status, duration) VALUES (%s, %s, %s, %s)",
            (caller, callee, status, duration)
        )
        conn.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        print(e)
        return jsonify({'error': 'Failed to log'}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/calls/history/<my_uid>', methods=['GET'])
def get_call_history(my_uid):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # Fetch calls where I was the caller OR the callee
        query = """
            SELECT 
                caller_uid, callee_uid, start_time, duration, status,
                CASE 
                    WHEN caller_uid = %s THEN 'outbound'
                    ELSE 'inbound'
                END as direction
            FROM call_logs 
            WHERE caller_uid = %s OR callee_uid = %s 
            ORDER BY start_time DESC 
            LIMIT 50
        """
        cursor.execute(query, (my_uid, my_uid, my_uid))
        logs = cursor.fetchall()
        return jsonify(logs), 200
    finally:
        cursor.close()
        conn.close()

# --- GROUPS ROUTES (NEW) ---

@app.route('/api/groups/create', methods=['POST'])
def create_group():
    data = request.json
    user_id = data.get('user_id') # Admin ID
    name = data.get('group_name')
    
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Create Group Entry
        group_uid = generate_group_uid()
        cursor.execute(
            "INSERT INTO groups (group_uid, group_name, created_by) VALUES (%s, %s, %s)",
            (group_uid, name, user_id)
        )
        group_db_id = cursor.lastrowid
        
        # 2. Add Creator as Admin Member
        # We need the user's UID to add to members table
        cursor.execute("SELECT sip_uid FROM users WHERE id = %s", (user_id,))
        user = cursor.fetchone()
        
        cursor.execute(
            "INSERT INTO group_members (group_id, user_uid, role) VALUES (%s, %s, 'admin')",
            (group_db_id, user['sip_uid'])
        )
        
        conn.commit()
        return jsonify({'success': True, 'group_uid': group_uid}), 200
    except Exception as e:
        print(e)
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/<user_uid>', methods=['GET'])
def get_my_groups(user_uid):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        query = """
            SELECT g.group_uid, g.group_name, gm.role 
            FROM groups g
            JOIN group_members gm ON g.id = gm.group_id
            WHERE gm.user_uid = %s
        """
        cursor.execute(query, (user_uid,))
        groups = cursor.fetchall()
        return jsonify(groups), 200
    finally:
        cursor.close()
        conn.close()


# --- EXTENDED GROUP ROUTES ---

@app.route('/api/groups/join', methods=['POST'])
def join_group():
    data = request.json
    user_id = data.get('user_id')
    group_uid = data.get('group_uid')
    
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Find Group
        cursor.execute("SELECT id FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()
        if not group: return jsonify({'error': 'Group ID not found'}), 404
        
        # 2. Get User UID
        cursor.execute("SELECT sip_uid FROM users WHERE id = %s", (user_id,))
        user = cursor.fetchone()

        # 3. Check if already member
        cursor.execute("SELECT * FROM group_members WHERE group_id = %s AND user_uid = %s", (group['id'], user['sip_uid']))
        if cursor.fetchone(): return jsonify({'error': 'Already a member'}), 409

        # 4. Add Member
        cursor.execute("INSERT INTO group_members (group_id, user_uid, role) VALUES (%s, %s, 'member')", (group['id'], user['sip_uid']))
        conn.commit()
        return jsonify({'success': True, 'group_name': 'Joined Group'}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/details/<group_uid>', methods=['GET'])
def get_group_details(group_uid):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # Get Group Info
        cursor.execute("SELECT id, group_name, group_uid FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()
        if not group: return jsonify({'error': 'Not found'}), 404

        # Get Members with Names (Join with Users table)
        query = """
            SELECT gm.user_uid, gm.role, u.full_name 
            FROM group_members gm
            LEFT JOIN users u ON gm.user_uid = u.sip_uid
            WHERE gm.group_id = %s
        """
        cursor.execute(query, (group['id'],))
        members = cursor.fetchall()
        
        return jsonify({'group': group, 'members': members}), 200
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/member/add', methods=['POST'])
def add_group_member():
    data = request.json
    # requester_uid is needed to check if they are admin
    requester_uid = data.get('requester_uid') 
    group_uid = data.get('group_uid')
    target_uid = data.get('target_uid')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Verify Group & Requester Role
        cursor.execute("SELECT id FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()
        
        cursor.execute("SELECT role FROM group_members WHERE group_id = %s AND user_uid = %s", (group['id'], requester_uid))
        req_role = cursor.fetchone()
        
        if not req_role or req_role['role'] != 'admin':
            return jsonify({'error': 'Permission Denied. Admins only.'}), 403

        # 2. Check if target exists in Users table
        cursor.execute("SELECT id FROM users WHERE sip_uid = %s", (target_uid,))
        if not cursor.fetchone(): return jsonify({'error': 'User UID does not exist'}), 404

        # 3. Add
        cursor.execute("INSERT INTO group_members (group_id, user_uid, role) VALUES (%s, %s, 'member')", (group['id'], target_uid))
        conn.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/member/remove', methods=['POST'])
def remove_group_member():
    data = request.json
    requester_uid = data.get('requester_uid')
    group_uid = data.get('group_uid')
    target_uid = data.get('target_uid')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT id FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()

        # Check Permission
        cursor.execute("SELECT role FROM group_members WHERE group_id = %s AND user_uid = %s", (group['id'], requester_uid))
        req_role = cursor.fetchone()
        
        # Allow if Admin OR if user is leaving themselves
        if (not req_role or req_role['role'] != 'admin') and (requester_uid != target_uid):
            return jsonify({'error': 'Permission Denied'}), 403

        cursor.execute("DELETE FROM group_members WHERE group_id = %s AND user_uid = %s", (group['id'], target_uid))
        conn.commit()
        return jsonify({'success': True}), 200
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/update', methods=['POST'])
def update_group():
    data = request.json
    requester_uid = data.get('requester_uid')
    group_uid = data.get('group_uid')
    new_name = data.get('group_name')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("SELECT id FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()

        # Check Permission
        cursor.execute("SELECT role FROM group_members WHERE group_id = %s AND user_uid = %s", (group['id'], requester_uid))
        req_role = cursor.fetchone()
        
        if not req_role or req_role['role'] != 'admin':
            return jsonify({'error': 'Permission Denied'}), 403

        cursor.execute("UPDATE groups SET group_name = %s WHERE id = %s", (new_name, group['id']))
        conn.commit()
        return jsonify({'success': True}), 200
    finally:
        cursor.close()
        conn.close()

@app.route('/api/groups/delete', methods=['POST'])
def delete_group():
    data = request.json
    requester_uid = data.get('requester_uid')
    group_uid = data.get('group_uid')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Get Group Info
        cursor.execute("SELECT id, created_by FROM groups WHERE group_uid = %s", (group_uid,))
        group = cursor.fetchone()
        
        if not group: 
            return jsonify({'error': 'Group not found'}), 404

        # 2. Get Requester ID
        cursor.execute("SELECT id FROM users WHERE sip_uid = %s", (requester_uid,))
        user = cursor.fetchone()

        # 3. Verify Ownership (Only the Creator can delete)
        if group['created_by'] != user['id']:
            return jsonify({'error': 'Permission Denied. Only the Creator can delete this group.'}), 403

        # 4. Delete (Cascade will remove members automatically)
        cursor.execute("DELETE FROM groups WHERE id = %s", (group['id'],))
        conn.commit()
        
        return jsonify({'success': True}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()


# --- SETTINGS & PRIVACY (NEW) ---

@app.route('/api/settings/update', methods=['POST'])
def update_settings():
    data = request.json
    user_id = data.get('user_id')
    privacy = data.get('privacy_mode') # 'everyone', 'contacts', 'dnd'
    status = data.get('status_message')
    
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "UPDATE users SET privacy_mode = %s, status_message = %s WHERE id = %s",
            (privacy, status, user_id)
        )
        conn.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()


@app.route('/api/settings/password', methods=['POST'])
def change_password():
    data = request.json
    user_id = data.get('user_id')
    current_pass = data.get('current_password')
    new_pass = data.get('new_password')

    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        # 1. Verify Current Password
        cursor.execute("SELECT id FROM users WHERE id = %s AND password_hash = %s", (user_id, current_pass))
        user = cursor.fetchone()

        if not user:
            return jsonify({'error': 'Current password is incorrect'}), 401

        # 2. Update to New Password
        cursor.execute("UPDATE users SET password_hash = %s WHERE id = %s", (new_pass, user_id))
        conn.commit()
        
        return jsonify({'success': True}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
    finally:
        cursor.close()
        conn.close()

@app.route('/api/privacy/block', methods=['POST'])
def block_user():
    data = request.json
    user_id = data.get('user_id')
    blocked_uid = data.get('blocked_uid')
    
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            "INSERT INTO blocked_users (user_id, blocked_uid) VALUES (%s, %s)",
            (user_id, blocked_uid)
        )
        conn.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        return jsonify({'error': 'Already blocked or error'}), 500
    finally:
        cursor.close()
        conn.close()

# --- POLLING (Existing Feature) ---
@app.route('/api/notifications/pending/<my_uid>', methods=['GET'])
def get_pending_requests(my_uid):
    conn = get_db_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        query = """
        SELECT u.full_name, u.sip_uid 
        FROM contacts c
        JOIN users u ON c.user_id = u.id
        WHERE c.contact_uid = %s
        AND c.user_id NOT IN (
            SELECT contact_uid FROM contacts WHERE user_id = (SELECT id FROM users WHERE sip_uid = %s)
        )
        """
        cursor.execute(query, (my_uid, my_uid))
        requests = cursor.fetchall()
        return jsonify(requests), 200
    except Exception as e:
        return jsonify([]), 200
    finally:
        cursor.close()
        conn.close()

if __name__ == '__main__':
    print("-------------------------------------------------------")
    print(" CALLSPHERE WEBRTC SIGNALING SERVER ON PORT 5000")
    print("-------------------------------------------------------")
    # Use socketio.run instead of app.run
    socketio.run(app, host='0.0.0.0', port=5000, debug=True)

# if __name__ == '__main__':
#     print("-------------------------------------------------------")
#     print(" CALLSPHERE SECURE SIGNALING SERVER RUNNING")
#     print("-------------------------------------------------------")
    
#     # Eventlet uses 'certfile' and 'keyfile' instead of 'ssl_context'
#     socketio.run(
#         app, 
#         host='0.0.0.0', 
#         port=5000, 
#         debug=True, 
#         certfile='cert.pem', 
#         keyfile='key.pem'
#     )