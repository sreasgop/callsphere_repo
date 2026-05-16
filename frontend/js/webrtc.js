/* =============================================
   CallSphere - PURE WEBRTC ENGINE (NO ASTERISK)
   ============================================= */

// Replace with your Flask server URL
// const SIGNAL_SERVER = "http://127.0.0.1:5000"; 
const SIGNAL_SERVER = "http://192.168.0.105:5000";

const ringtone = new Audio('https://actions.google.com/sounds/v1/alarms/digital_watch_alarm_long.ogg');
ringtone.loop = true;

class WebRTCEngine {
    constructor() {
        this.socket = null;
        this.pc = null;
        this.localStream = null;
        this.targetUid = null; // The person we are talking to
        this.myUid = null;

        // ICE Servers (STUN) for P2P connectivity
        this.pcConfig = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ],
            iceCandidatePoolSize: 10
        };
    }

    /**
     * Initialize Socket connection and listeners
     * Called by app.js when dashboard loads
     */
    init(user) {
        if (!user || !user.sip_uid) return;
        this.myUid = user.sip_uid;


        // // 1. Connect to Flask-SocketIO
        this.socket = io(SIGNAL_SERVER);

        // Force HTTPS and Secure transport
        // this.socket = io(SIGNAL_SERVER, {
        //     secure: true,
        //     rejectUnauthorized: false // This tells Socket.io to accept your self-signed cert
        // });

        this.socket.on('connect', () => {
            console.log("[WebRTC] Connected to Signaling Server");
            // Register our 10-digit ID so people can find us
            this.socket.emit('register-id', { uid: this.myUid });
            this.updateStatus('registered');
        });

        // 2. Listen for Incoming Calls
        this.socket.on('incoming-call', async (data) => {
            console.log("[WebRTC] Incoming call from:", data.from);
            this.targetUid = data.from;

            ringtone.play().catch(e => { });

            const result = await Swal.fire({
                title: 'Incoming Call',
                text: `${data.from} is calling...`,
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Answer',
                cancelButtonColor: '#d63031',
                allowOutsideClick: false
            });

            ringtone.pause();
            if (result.isConfirmed) {
                this.answerCall(data.offer);
            } else {
                this.terminate();
            }
        });

        // 3. Listen for Answer (when we are the caller)
        this.socket.on('call-answered', async (data) => {
            console.log("[WebRTC] Call Accepted by remote");
            await this.pc.setRemoteDescription(new RTCSessionDescription(data.answer));
            if (window.startCallTimer) window.startCallTimer();
        });

        // 4. Listen for ICE Candidates from the other person
        this.socket.on('remote-ice-candidate', async (data) => {
            try {
                if (this.pc) {
                    await this.pc.addIceCandidate(new RTCIceCandidate(data.candidate));
                }
            } catch (e) {
                console.error("[WebRTC] Error adding ICE candidate", e);
            }
        });

        this.socket.on('call-ended', () => {
            console.log("[WebRTC] Remote peer hung up.");
            // Call the UI endCall, which handles the engine termination
            if (window.endCall) window.endCall();
        });

        this.socket.on('disconnect', () => this.updateStatus('disconnected'));
    }

    /**
     * Start a call to a 10-digit UID
     */
    async call(targetUid) {
        console.log("[WebRTC] Dialing:", targetUid);
        this.targetUid = targetUid;

        await this.setupPeerConnection();

        // Create Offer
        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);

        // Send Offer through Socket
        this.socket.emit('make-offer', {
            targetUid: this.targetUid,
            callerUid: this.myUid,
            offer: offer
        });
    }

    /**
     * Respond to an incoming offer
     */
    async answerCall(offer) {
        await this.setupPeerConnection();

        // Set the other person's offer as Remote Description
        await this.pc.setRemoteDescription(new RTCSessionDescription(offer));

        // Create Answer
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);

        // Send Answer back through Socket
        this.socket.emit('make-answer', {
            targetUid: this.targetUid,
            answer: answer
        });

        if (window.showCallScreen) window.showCallScreen(this.targetUid);
        if (window.startCallTimer) window.startCallTimer();
    }

    /**
     * Core WebRTC Setup: Camera, Tracks, and PeerConnection
     */
    // async setupPeerConnection() {
    //     // 1. Get Local Media (Explicitly request audio!)
    //     try {
    //         this.localStream = await navigator.mediaDevices.getUserMedia({
    //             audio: true,
    //             video: true
    //         });

    //         const lv = document.getElementById('local-video');
    //         if (lv) {
    //             lv.srcObject = this.localStream;
    //             lv.muted = true; // Never hear yourself
    //             lv.play();
    //         }
    //     } catch (e) {
    //         Swal.fire("Camera Error", "Could not access camera/mic.", "error");
    //         throw e;
    //     }

    //     // 2. Initialize RTCPeerConnection
    //     this.pc = new RTCPeerConnection(this.pcConfig);

    //     // 3. Add Local Tracks to the connection
    //     this.localStream.getTracks().forEach(track => {
    //         this.pc.addTrack(track, this.localStream);
    //     });

    //     // 4. Handle Remote Tracks (The "Audio Fix" part)
    //     this.pc.ontrack = (event) => {
    //         console.log("[WebRTC] Receiving Remote Stream");
    //         const rv = document.getElementById('remote-video');
    //         if (rv) {
    //             // Attach the first stream from the tracks
    //             rv.srcObject = event.streams[0];
    //             rv.play().catch(console.error);
    //         }
    //     };

    //     // 5. Handle ICE Candidates (Networking info)
    //     this.pc.onicecandidate = (event) => {
    //         if (event.candidate) {
    //             this.socket.emit('send-ice', {
    //                 targetUid: this.targetUid,
    //                 candidate: event.candidate
    //             });
    //         }
    //     };

    //     // Handle connection state changes
    //     this.pc.onconnectionstatechange = () => {
    //         if (this.pc.connectionState === 'disconnected' || this.pc.connectionState === 'failed') {
    //             this.terminate();
    //         }
    //     };
    // }

    async setupPeerConnection() {
        console.log("[WebRTC] Setting up PeerConnection...");

        // 1. Get Local Media
        try {
            this.localStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true
                },
                video: true
            });

            const lv = document.getElementById('local-video');
            if (lv) {
                lv.srcObject = this.localStream;
                lv.muted = true; // IMPORTANT: Mute local only
                lv.play().catch(e => console.error("Local play failed", e));
            }
        } catch (e) {
            console.error("Camera access failed", e);
            return;
        }

        // 2. Initialize PC
        this.pc = new RTCPeerConnection(this.pcConfig);

        // 3. IMPORTANT: Add tracks BEFORE creating the offer/answer
        this.localStream.getTracks().forEach(track => {
            console.log("[WebRTC] Adding track to PC:", track.kind);
            this.pc.addTrack(track, this.localStream);
        });

        // 4. Handle incoming remote tracks
        this.pc.ontrack = (event) => {
            console.log("[WebRTC] Incoming Remote Track:", event.track.kind);
            const rv = document.getElementById('remote-video');
            if (rv) {
                // event.streams[0] contains the remote audio and video
                if (rv.srcObject !== event.streams[0]) {
                    rv.srcObject = event.streams[0];
                    console.log("[WebRTC] Attached Remote Stream to DOM");
                }

                // FORCE PLAY: This is the fix for audio
                rv.play().catch(err => {
                    console.warn("Autoplay blocked. User must click to hear audio.");
                    // Create a temporary "Click to Unmute" button if needed
                });
            }
        };

        // 5. ICE Candidate handling
        this.pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.socket.emit('send-ice', {
                    targetUid: this.targetUid,
                    candidate: event.candidate
                });
            }
        };
    }


    /**
     * End the call and cleanup
     */
    // terminate() {
    //     console.log("[WebRTC] Terminating Session");

    //     if (this.pc) {
    //         this.pc.close();
    //         this.pc = null;
    //     }

    //     if (this.localStream) {
    //         this.localStream.getTracks().forEach(track => track.stop());
    //         this.localStream = null;
    //     }

    //     ringtone.pause();

    //     // Hide UI call screen (app.js helper)
    //     if (window.endCall) window.endCall();
    // }


    terminate() {
        // 1. If the peer connection is already gone, stop immediately.
        // This is our shield against infinite loops.
        if (!this.pc) return;

        console.log("[WebRTC] Terminating Session and informing peer...");

        // 2. Tell the other person to hang up BEFORE we destroy our local connection
        if (this.socket && this.targetUid) {
            this.socket.emit('end-call', {
                targetUid: this.targetUid,
                callerUid: this.myUid
            });
        }

        // 3. Close the PeerConnection
        this.pc.close();
        this.pc = null; // Set to null so the 'if (!this.pc)' check works next time

        // 4. Stop the Camera and Microphone
        if (this.localStream) {
            this.localStream.getTracks().forEach(track => {
                track.stop();
                console.log(`[WebRTC] Stopped ${track.kind} track`);
            });
            this.localStream = null;
        }

        // 5. Reset internal state
        this.targetUid = null;
        ringtone.pause();
    }

    updateStatus(status) {
        const el = document.querySelector('.connection-status');
        if (!el) return;
        el.innerHTML = status === 'registered' ? '<i class="bi bi-check-circle-fill"></i> Online' : '<i class="bi bi-wifi-off"></i> Offline';
        el.className = 'connection-status small ' + (status === 'registered' ? 'text-success' : 'text-danger');
    }
}

// Global Instance for app.js to use
window.VoIP = new WebRTCEngine();