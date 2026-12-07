<?php
declare(strict_types=1);

/**
 * SAKE AI STUDIO — Multi-Provider PHP 8.3 LiteSpeed Relay (Groq, Gemini, OpenRouter, Custom)
 * Zero-Cold-Start · SSRF-Safe · No Server-Side Key Storage
 * Developed by Muhammad Ma'mun, S.Sos
 */
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate');

function ai_json(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function ai_is_safe_public_https(string $url): bool {
    $parts = parse_url($url);
    if (!is_array($parts) || strtolower((string)($parts['scheme'] ?? '')) !== 'https') {
        return false;
    }
    $host = strtolower((string)($parts['host'] ?? ''));
    if ($host === '' || $host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal')) {
        return false;
    }
    $ips = @gethostbynamel($host);
    if (!is_array($ips) || count($ips) === 0) {
        return false;
    }
    foreach ($ips as $ip) {
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) {
            return false;
        }
    }
    return true;
}

function ai_http_post(string $url, array $headers, array $payload): array {
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        CURLOPT_TIMEOUT => 90,
        CURLOPT_CONNECTTIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => true
    ]);
    $raw = curl_exec($ch);
    $err = curl_error($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw === false) {
        return ['ok' => false, 'status' => 502, 'error' => 'Gagal menghubungi server AI: ' . $err];
    }
    $decoded = json_decode($raw, true);
    return ['ok' => $code >= 200 && $code < 300, 'status' => $code, 'data' => is_array($decoded) ? $decoded : null, 'raw' => $raw];
}

$route = trim((string)($_GET['route'] ?? ''), '/');
if ($route === '') {
    $uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    $route = trim((string)preg_replace('#^/api/?#', '', $uriPath), '/');
}
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

if ($route === 'health' && $method === 'GET') {
    ai_json(200, [
        'ok' => true,
        'service' => 'sake-ai-studio',
        'engine' => 'php-litespeed',
        'version' => '1.0.0',
        'providers' => ['groq', 'gemini', 'openrouter', 'custom'],
        'credit' => "Developed by Muhammad Ma'mun, S.Sos",
        'timestamp' => gmdate('c')
    ]);
}

if ($route === 'chat' && $method === 'POST') {
    $rawBody = file_get_contents('php://input');
    if ($rawBody !== false && strlen($rawBody) > 512 * 1024) {
        ai_json(413, ['error' => 'Pesan terlalu besar (maks 512 KB).']);
    }
    $body = $rawBody ? json_decode($rawBody, true) : null;
    if (!is_array($body)) {
        ai_json(400, ['error' => 'Format request JSON tidak valid.']);
    }

    $provider = strtolower(trim((string)($body['provider'] ?? 'groq')));
    $apiKey = trim((string)($body['apiKey'] ?? ''));
    $model = trim((string)($body['model'] ?? ''));
    $systemPrompt = trim((string)($body['systemPrompt'] ?? ''));
    $temperature = max(0.0, min(1.8, (float)($body['temperature'] ?? 0.7)));
    $messagesIn = is_array($body['messages'] ?? null) ? $body['messages'] : [];

    if ($apiKey === '') {
        ai_json(400, ['error' => 'API Key belum diisi. Klik tombol Pengaturan API di pojok kanan atas untuk memasukkan API key gratis Groq / Gemini / OpenRouter.']);
    }
    if ($model === '') {
        ai_json(400, ['error' => 'Model AI wajib dipilih.']);
    }
    if (count($messagesIn) === 0) {
        ai_json(400, ['error' => 'Pesan chat tidak boleh kosong.']);
    }

    $cleanMessages = [];
    foreach (array_slice($messagesIn, -30) as $m) {
        if (!is_array($m)) continue;
        $role = ($m['role'] ?? '') === 'assistant' ? 'assistant' : 'user';
        $content = trim((string)($m['content'] ?? ''));
        if ($content !== '') {
            $cleanMessages[] = ['role' => $role, 'content' => mb_substr($content, 0, 24000)];
        }
    }
    if (count($cleanMessages) === 0) {
        ai_json(400, ['error' => 'Isi pesan tidak boleh kosong.']);
    }

    $t0 = microtime(true);

    if ($provider === 'gemini') {
        $safeModel = preg_replace('/[^a-zA-Z0-9._-]/', '', $model);
        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode((string)$safeModel) . ':generateContent';
        $contents = [];
        foreach ($cleanMessages as $m) {
            $contents[] = [
                'role' => $m['role'] === 'assistant' ? 'model' : 'user',
                'parts' => [['text' => $m['content']]]
            ];
        }
        $payload = [
            'contents' => $contents,
            'generationConfig' => ['temperature' => $temperature]
        ];
        if ($systemPrompt !== '') {
            $payload['system_instruction'] = ['parts' => [['text' => $systemPrompt]]];
        }
        $res = ai_http_post($url, ['x-goog-api-key: ' . $apiKey], $payload);
        $latencyMs = (int)round((microtime(true) - $t0) * 1000);
        if (!$res['ok']) {
            $msg = $res['data']['error']['message'] ?? ('Gemini API error HTTP ' . $res['status']);
            ai_json($res['status'] >= 400 && $res['status'] < 600 ? $res['status'] : 502, ['error' => $msg]);
        }
        $parts = $res['data']['candidates'][0]['content']['parts'] ?? [];
        $replyParts = [];
        foreach ($parts as $p) {
            if (isset($p['text'])) $replyParts[] = (string)$p['text'];
        }
        $reply = trim(implode("\n", $replyParts));
        if ($reply === '') {
            ai_json(502, ['error' => 'Model Gemini tidak mengembalikan teks balasan.']);
        }
        ai_json(200, [
            'ok' => true,
            'provider' => 'gemini',
            'model' => $safeModel,
            'reply' => $reply,
            'latencyMs' => $latencyMs
        ]);
    }

    // OpenAI-compatible providers: groq, openrouter, custom
    if ($provider === 'groq') {
        $url = 'https://api.groq.com/openai/v1/chat/completions';
        $headers = ['Authorization: Bearer ' . $apiKey];
    } elseif ($provider === 'openrouter') {
        $url = 'https://openrouter.ai/api/v1/chat/completions';
        $headers = [
            'Authorization: Bearer ' . $apiKey,
            'HTTP-Referer: https://ai.sake.my.id',
            'X-Title: Sake AI Studio'
        ];
    } elseif ($provider === 'custom') {
        $base = rtrim(trim((string)($body['baseUrl'] ?? '')), '/');
        if (!ai_is_safe_public_https($base)) {
            ai_json(400, ['error' => 'Base URL kustom wajib memakai HTTPS publik yang valid.']);
        }
        $url = str_ends_with($base, '/chat/completions') ? $base : $base . '/chat/completions';
        $headers = ['Authorization: Bearer ' . $apiKey];
    } else {
        ai_json(400, ['error' => 'Provider AI tidak dikenal.']);
    }

    $oaMessages = [];
    if ($systemPrompt !== '') {
        $oaMessages[] = ['role' => 'system', 'content' => $systemPrompt];
    }
    foreach ($cleanMessages as $m) {
        $oaMessages[] = $m;
    }

    $res = ai_http_post($url, $headers, [
        'model' => $model,
        'messages' => $oaMessages,
        'temperature' => $temperature
    ]);
    $latencyMs = (int)round((microtime(true) - $t0) * 1000);
    if (!$res['ok']) {
        $msg = $res['data']['error']['message'] ?? ($res['data']['message'] ?? ('Provider error HTTP ' . $res['status']));
        ai_json($res['status'] >= 400 && $res['status'] < 600 ? $res['status'] : 502, ['error' => $msg]);
    }

    $reply = trim((string)($res['data']['choices'][0]['message']['content'] ?? ''));
    if ($reply === '') {
        ai_json(502, ['error' => 'Server AI tidak mengembalikan teks balasan.']);
    }

    ai_json(200, [
        'ok' => true,
        'provider' => $provider,
        'model' => $model,
        'reply' => $reply,
        'usage' => $res['data']['usage'] ?? null,
        'latencyMs' => $latencyMs
    ]);
}

ai_json(404, ['error' => 'Endpoint tidak ditemukan.']);
