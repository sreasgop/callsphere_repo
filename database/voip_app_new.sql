-- ==========================================
-- 1. USERS & PROFILE SETTINGS
-- ==========================================
CREATE TABLE users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL, -- Storing plaintext for Asterisk simple auth
    sip_uid VARCHAR(12) NOT NULL UNIQUE, -- The 10-digit Phone Number
    
    -- New: Privacy & Settings
    avatar_color VARCHAR(10) DEFAULT '#6c5ce7', -- Custom profile aesthetic
    status_message VARCHAR(150) DEFAULT 'Available',
    
    -- Privacy Controls
    -- 'everyone': Anyone can call
    -- 'contacts': Only saved contacts can call
    -- 'dnd': Do Not Disturb (Reject all)
    privacy_mode ENUM('everyone', 'contacts', 'dnd') DEFAULT 'everyone',
    allow_random_calls BOOLEAN DEFAULT FALSE, -- For the "Random Dial" feature
    
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ==========================================
-- 2. CONTACTS (Address Book)
-- ==========================================
CREATE TABLE contacts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,          -- The owner of the address book
    contact_uid VARCHAR(12) NOT NULL, -- The friend's UID
    contact_name VARCHAR(100),     -- Custom Nickname (e.g., "Mom", "Boss")
    notes TEXT,                    -- New: Custom notes for this person
    is_favorite BOOLEAN DEFAULT FALSE, -- To pin to top of list
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ==========================================
-- 3. CALL HISTORY (Recents & Missed)
-- ==========================================
CREATE TABLE call_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    caller_uid VARCHAR(12) NOT NULL,
    callee_uid VARCHAR(12) NOT NULL,
    
    start_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    end_time TIMESTAMP NULL,
    duration INT DEFAULT 0, -- In seconds
    
    -- Status determines if it shows as Red (Missed) or Blue (Answered)
    status ENUM('completed', 'missed', 'rejected', 'busy') NOT NULL,
    
    INDEX (caller_uid),
    INDEX (callee_uid)
);

-- ==========================================
-- 4. GROUPS (Conference Rooms)
-- ==========================================
CREATE TABLE groups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_uid VARCHAR(15) NOT NULL UNIQUE, -- Virtual number for the conference (e.g. 90001)
    group_name VARCHAR(100) NOT NULL,
    description VARCHAR(255),
    created_by INT NOT NULL, -- Admin ID
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
);

-- ==========================================
-- 5. GROUP MEMBERS (Access Control)
-- ==========================================
CREATE TABLE group_members (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id INT NOT NULL,
    user_uid VARCHAR(12) NOT NULL,
    role ENUM('admin', 'member') DEFAULT 'member',
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

-- ==========================================
-- 6. BLOCKED USERS (Privacy)
-- ==========================================
CREATE TABLE blocked_users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,       -- The person doing the blocking
    blocked_uid VARCHAR(12) NOT NULL, -- The person being blocked
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- ==========================================
-- 7. ASTERISK REALTIME VIEWS (The Engine Link)
-- Don't change these; they map the new tables to Asterisk
-- ==========================================

-- Endpoints View (Users)
CREATE OR REPLACE VIEW sip_endpoints_view AS
SELECT 
    sip_uid AS id, 
    'transport-wss' AS transport,
    sip_uid AS aors,
    sip_uid AS auth,
    'default' AS context,
    'all' AS disallow,
    'ulaw,vp8' AS allow,
    'yes' AS direct_media,
    'yes' AS ice_support,
    'yes' AS use_avpf,
    'yes' AS force_rport,
    'yes' AS rewrite_contact,
    'yes' AS rtcp_mux,
    'yes' AS webrtc,
    'dtls' AS media_encryption,
    '/etc/asterisk/keys/asterisk.pem' AS dtls_cert_file,
    '/etc/asterisk/keys/asterisk.pem' AS dtls_private_key,
    'actpass' AS dtls_setup,
    'no' AS dtls_verify
FROM users;

-- Auth View (Passwords)
CREATE OR REPLACE VIEW sip_auths_view AS
SELECT 
    sip_uid AS id,
    'userpass' AS auth_type,
    password_hash AS password,
    sip_uid AS username
FROM users;

-- AOR View (Location)
CREATE OR REPLACE VIEW sip_aors_view AS
SELECT 
    sip_uid AS id,
    1 AS max_contacts,
    3600 AS default_expiration
FROM users;

-- ==========================================
-- 8. INITIAL ADMIN USER (For Database Access)
-- ==========================================
-- Ensures Python can connect immediately
CREATE USER IF NOT EXISTS 'admin'@'localhost' IDENTIFIED BY 'admin123';
GRANT ALL PRIVILEGES ON voip_app.* TO 'admin'@'localhost';
FLUSH PRIVILEGES;