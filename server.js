const WebSocket = require('ws');
const fs = require('fs');
const path = require('path');

// Message storage file path (use env var for persistent volume)
const messagesFile = process.env.HISTORY_FILE || path.join(__dirname, 'chat_history.json');

// Load chat history from file
function loadHistory() {
    try {
        if (fs.existsSync(messagesFile)) {
            const data = fs.readFileSync(messagesFile, 'utf8');
            const history = JSON.parse(data);
            // Keep only recent 1000 messages to avoid file bloat
            return history.slice(-1000);
        }
    } catch (err) {
        console.error('Failed to load history:', err);
    }
    return [];
}

// Save message to file
function saveMessage(message) {
    try {
        let history = loadHistory();
        history.push(message);
        // Retain only recent 1000 messages
        if (history.length > 1000) {
            history = history.slice(-1000);
        }
        fs.writeFileSync(messagesFile, JSON.stringify(history, null, 2));
    } catch (err) {
        console.error('Failed to save message:', err);
    }
}

// WebSocket server (listen on env PORT for ClawCloud)
const wss = new WebSocket.Server({ 
    host: '0.0.0.0',  // 支持 IPv6
    port: process.env.PORT || 8080  // 默认 8080
});
const clients = new Map(); // Store client connections with nicknames

wss.on('connection', (ws) => {
    console.log('New client connected');

    ws.on('message', (data) => {
        try {
            const message = JSON.parse(data.toString());
            
            if (message.type === 'nickname') {
                // Register nickname
                clients.set(ws, message.content);
                console.log(`Client registered nickname: ${message.content}`);
                ws.send(JSON.stringify({ type: 'system', content: `Welcome ${message.content} to the chat room!` }));
                
                // Broadcast new user join
                const joinMsg = {
                    type: 'system',
                    content: `${message.content} joined the chat room`,
                    timestamp: new Date().toISOString()
                };
                broadcast(joinMsg);
                return;
            }
            
            if (message.type === 'get_history') {
                // Send history to client
                const history = loadHistory();
                ws.send(JSON.stringify({ type: 'history', content: history }));
                return;
            }

            // Add nickname and timestamp to message
            message.nickname = clients.get(ws) || 'Anonymous';
            message.timestamp = message.timestamp || new Date().toISOString();
            
            // Save to history
            saveMessage(message);
            
            // Broadcast to all clients
            broadcast(message);
        } catch (err) {
            console.error('Message processing error:', err);
        }
    });

    ws.on('close', () => {
        const nickname = clients.get(ws);
        if (nickname) {
            console.log(`Client ${nickname} disconnected`);
            clients.delete(ws);
            
            // Broadcast user leave (optional)
            const leaveMsg = {
                type: 'system',
                content: `${nickname} left the chat room`,
                timestamp: new Date().toISOString()
            };
            broadcast(leaveMsg);
        }
    });

    ws.on('error', (err) => {
        console.error('WebSocket error:', err);
    });
});

// Broadcast message to all connected clients
function broadcast(message) {
    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            try {
                client.send(JSON.stringify(message));
            } catch (err) {
                console.error('Broadcast error:', err);
            }
        }
    });
}

console.log(`WebSocket server running on port ${process.env.PORT || 8080}`);