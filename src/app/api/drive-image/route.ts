import { NextResponse, type NextRequest } from 'next/server';

/**
 * Proxy tải & đệm ảnh chia sẻ công khai từ Google Drive ("Anyone with the link")
 * giúp hiển thị ổn định 100% trên mọi trình duyệt Điện thoại (Safari, Chrome, Zalo) và Máy tính,
 * tránh lỗi chặn cookie bên thứ ba / CORS của drive.google.com/uc.
 */
export async function GET(req: NextRequest) {
  const fileId = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(fileId)) {
    return NextResponse.json({ error: 'Mã tệp Google Drive không hợp lệ.' }, { status: 400 });
  }

  const candidateUrls = [
    `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`,
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w1600`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
  ];

  for (const targetUrl of candidateUrls) {
    try {
      const upstream = await fetch(targetUrl, {
        headers: {
          Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
          'User-Agent': 'Mozilla/5.0 (compatible; NganHangDeToan/1.0)',
        },
        redirect: 'follow',
      });
      if (!upstream.ok) continue;
      const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/')) continue;

      const bytes = await upstream.arrayBuffer();
      if (bytes.byteLength < 64) continue;

      return new NextResponse(bytes, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(bytes.byteLength),
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      // try next fallback endpoint
    }
  }

  return NextResponse.json(
    {
      error:
        'Không tải được ảnh từ Google Drive. Vui lòng kiểm tra ảnh đã bật quyền "Bất kỳ ai có đường liên kết đều xem được" (Anyone with the link).',
    },
    { status: 502 }
  );
}
