// Command nightsky serves the app, built into the binary.
package main

//go:generate go run ./cmd/build

import (
	"crypto/sha256"
	"embed"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"strings"
	"time"
)

// Made from web/ by `go generate`.
//
//go:embed dist
var embedded embed.FS

func handler() (http.Handler, error) {
	files, err := fs.Sub(embedded, "dist")
	if err != nil {
		return nil, err
	}
	// Minimal images have no system MIME table, and browsers want this type
	// for an installable app.
	for ext, kind := range map[string]string{".webmanifest": "application/manifest+json", ".woff2": "font/woff2"} {
		if err := mime.AddExtensionType(ext, kind); err != nil {
			return nil, err
		}
	}
	// Embedded files have no modification time, so revalidate by content.
	etags := map[string]string{}
	err = fs.WalkDir(files, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		data, err := fs.ReadFile(files, name)
		etags["/"+name] = fmt.Sprintf(`"%x"`, sha256.Sum256(data))
		return err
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
		if tag, ok := etags[name]; ok {
			h.Set("ETag", tag)
			h.Set("Cache-Control", "no-cache")
		}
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
