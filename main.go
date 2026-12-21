// Command nightsky serves the app's static files, built into the binary.
package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"embed"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"path"
	"strconv"
	"strings"
	"time"
)

//go:embed public
var embedded embed.FS

// Text formats worth compressing. Images are already compressed.
var compressible = map[string]bool{
	".html": true, ".js": true, ".json": true, ".webmanifest": true,
	".xml": true, ".txt": true, ".md": true, ".css": true, ".svg": true,
}

// A file's validator and, for text that shrinks, its gzip form.
type asset struct {
	etag   string
	text   bool   // a compressible type, so the answer depends on Accept-Encoding
	gzip   []byte // nil when compression does not help
	gzETag string
}

func compress(data []byte) ([]byte, error) {
	var out bytes.Buffer
	zw, err := gzip.NewWriterLevel(&out, gzip.BestCompression)
	if err != nil {
		return nil, err
	}
	if _, err := zw.Write(data); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

// acceptsGzip reports whether an Accept-Encoding header allows gzip.
func acceptsGzip(header string) bool {
	star, named, allowed := false, false, false
	for _, part := range strings.Split(header, ",") {
		coding, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		coding = strings.ToLower(strings.TrimSpace(coding))
		if coding != "gzip" && coding != "x-gzip" && coding != "*" {
			continue
		}
		ok := true
		if q, found := strings.CutPrefix(strings.ReplaceAll(strings.ToLower(params), " ", ""), "q="); found {
			value, err := strconv.ParseFloat(q, 64)
			ok = err != nil || value > 0
		}
		if coding == "*" {
			star = ok
		} else {
			named, allowed = true, ok
		}
	}
	if named {
		return allowed
	}
	return star
}

// matches reports whether an If-None-Match header names the validator.
func matches(header, etag string) bool {
	for _, tag := range strings.Split(header, ",") {
		tag = strings.TrimPrefix(strings.TrimSpace(tag), "W/")
		if tag == etag || tag == "*" {
			return true
		}
	}
	return false
}

func handler() (http.Handler, error) {
	files, err := fs.Sub(embedded, "public")
	if err != nil {
		return nil, err
	}
	// Minimal images have no system MIME table, and browsers want this type
	// for an installable app.
	if err := mime.AddExtensionType(".webmanifest", "application/manifest+json"); err != nil {
		return nil, err
	}
	// Embedded files have no modification time, so revalidate by content.
	// Text is compressed once, here, and never per request.
	assets := map[string]asset{}
	err = fs.WalkDir(files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(files, name)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(data)
		a := asset{etag: fmt.Sprintf(`"%x"`, sum), text: compressible[path.Ext(name)]}
		if a.text && len(data) >= 1024 {
			packed, err := compress(data)
			if err != nil {
				return err
			}
			if len(packed) < len(data)*9/10 {
				// The two forms are different bytes, so they need different validators.
				a.gzip, a.gzETag = packed, fmt.Sprintf(`"%x-gzip"`, sum)
			}
		}
		assets["/"+name] = a
		return nil
	})
	if err != nil {
		return nil, err
	}
	static := http.FileServerFS(files)
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprintln(w, "ok") })
	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		name := r.URL.Path
		if strings.HasSuffix(name, "/") {
			name += "index.html"
		}
		a, ok := assets[name]
		if !ok {
			static.ServeHTTP(w, r)
			return
		}
		h.Set("Cache-Control", "no-cache")
		if a.text {
			h.Set("Vary", "Accept-Encoding")
		}
		// "/index.html" is left to the file server, which redirects it to "/".
		if a.gzip != nil && !strings.HasSuffix(r.URL.Path, "/index.html") && acceptsGzip(r.Header.Get("Accept-Encoding")) {
			h.Set("ETag", a.gzETag)
			h.Set("Content-Encoding", "gzip")
			if kind := mime.TypeByExtension(path.Ext(name)); kind != "" {
				h.Set("Content-Type", kind)
			}
			if matches(r.Header.Get("If-None-Match"), a.gzETag) {
				h.Del("Content-Type")
				h.Del("Content-Encoding")
				w.WriteHeader(http.StatusNotModified)
				return
			}
			h.Set("Content-Length", strconv.Itoa(len(a.gzip)))
			if r.Method != http.MethodHead {
				w.Write(a.gzip)
			}
			return
		}
		h.Set("ETag", a.etag)
		static.ServeHTTP(w, r)
	})
	return mux, nil
}

func main() {
	h, err := handler()
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{Addr: ":8080", Handler: h, ReadTimeout: 10 * time.Second, WriteTimeout: time.Minute, IdleTimeout: 2 * time.Minute}
	log.Print("listening on ", srv.Addr)
	log.Fatal(srv.ListenAndServe())
}
