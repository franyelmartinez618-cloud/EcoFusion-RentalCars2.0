import "./MediaEmbed.css";

function resolveMedia(url, requestedType = "image") {
    let parsed;
    try {
        parsed = new URL(String(url || "").trim());
        if (parsed.protocol !== "https:") return { kind: "invalid" };
    } catch {
        return { kind: "invalid" };
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const videoFile = /\.(mp4|m4v|webm|ogv|ogg|m3u8)(?:$|\?)/i.test(parsed.href);

    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtube-nocookie.com") {
        const id = host === "youtu.be"
            ? parsed.pathname.split("/").filter(Boolean)[0]
            : parsed.searchParams.get("v") || parsed.pathname.match(/\/(?:shorts|embed|live)\/([^/?]+)/)?.[1];
        if (id && /^[\w-]{6,20}$/.test(id)) {
            return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${id}?rel=0` };
        }
    }

    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
        const id = parsed.pathname.match(/\/video\/(\d+)/)?.[1];
        if (id) return { kind: "embed", src: `https://www.tiktok.com/embed/v2/${id}` };
    }

    if (host === "instagram.com" || host.endsWith(".instagram.com")) {
        const match = parsed.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/i);
        if (match) return { kind: "embed", src: `https://www.instagram.com/${match[1] === "reels" ? "reel" : match[1]}/${match[2]}/embed` };
    }

    if (host === "vimeo.com" || host === "player.vimeo.com") {
        const id = host === "player.vimeo.com"
            ? parsed.pathname.match(/\/video\/(\d+)/)?.[1]
            : parsed.pathname.match(/^\/(\d+)/)?.[1];
        if (id) return { kind: "embed", src: `https://player.vimeo.com/video/${id}` };
    }

    if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch") {
        return { kind: "embed", src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(parsed.href)}&show_text=false` };
    }

    if (videoFile) return { kind: "file", src: parsed.href };
    if (requestedType === "image") return { kind: "image", src: parsed.href };
    return { kind: "link", src: parsed.href };
}

export default function MediaEmbed({ url, type = "image", alt = "Frankey RentalsCars media", className = "", language = "es", priority = false }) {
    if (!url) return null;
    const media = resolveMedia(url, type);
    const es = language === "es";
    const classNames = ["media-embed", className].filter(Boolean).join(" ");

    if (media.kind === "invalid") {
        return <div className={classNames} role="status">{es ? "La dirección multimedia no es válida. Usa un enlace HTTPS." : "This media address is not valid. Use an HTTPS link."}</div>;
    }
    if (media.kind === "image") {
        return <div className={classNames}><img src={media.src} alt={alt} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" /></div>;
    }
    if (media.kind === "file") {
        return <div className={classNames}><video src={media.src} controls playsInline preload="metadata" aria-label={alt} /></div>;
    }
    if (media.kind === "embed") {
        return <div className={classNames}><iframe
            src={media.src}
            title={alt}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
        /></div>;
    }
    return <a className={classNames + " media-embed__external"} href={media.src} target="_blank" rel="noopener noreferrer">
        <span aria-hidden="true">↗</span>
        <strong>{es ? "Abrir contenido multimedia" : "Open media content"}</strong>
        <small>{es ? "El enlace se abrirá en una pestaña segura." : "The link will open in a secure new tab."}</small>
    </a>;
}
