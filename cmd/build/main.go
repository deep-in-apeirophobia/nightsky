// Command build turns web/, the app's source, into dist/, the files the server
// embeds. Run it with `go generate`.
//
// Every page's scripts and styles are bundled, minified and written into the
// page itself, for two reasons that come from how the service is hosted:
//
//   - Each visitor is limited to 30 requests a second with a burst of 60, and a
//     first visit asks for everything twice: once for the page and once more for
//     the service worker's offline copy. Serving the modules one by one would
//     run into that limit.
//   - During a deploy the old and the new version serve side by side for a
//     moment. A page that carries its own code can't end up half old, half new.
package main

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"io/fs"
	"log"
	"maps"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	"github.com/evanw/esbuild/pkg/api"
)

// Stands for the version in web/index.html and web/sw.js.
const placeholder = "{{version}}"

var (
	stylesheet = regexp.MustCompile(`<link rel="stylesheet" href="([^"]+)">`)
	script     = regexp.MustCompile(`<script type="module" src="([^"]+)"></script>`)
)

func main() {
	log.SetFlags(0)
	files, err := build("web")
	if err != nil {
		log.Fatal(err)
	}
	if err := write("dist", files); err != nil {
		log.Fatal(err)
	}
	log.Printf("dist: %d files, index.html is %d KB", len(files), len(files["index.html"])/1024)
}

// build returns the finished files by their path in dist.
func build(source string) (map[string][]byte, error) {
	files := map[string][]byte{}
	err := filepath.WalkDir(source, func(name string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(source, name)
		if err != nil {
			return err
		}
		// Modules and stylesheets go into the pages that use them.
		if entry.IsDir() {
			if rel == "js" || rel == "css" {
				return fs.SkipDir
			}
			return nil
		}
		if filepath.Ext(name) == ".css" {
			return nil
		}
		data, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		if filepath.Ext(name) == ".html" {
			if data, err = inline(name, data); err != nil {
				return err
			}
		}
		files[filepath.ToSlash(rel)] = data
		return nil
	})
	if err != nil {
		return nil, err
	}
	return files, stamp(files)
}

// inline replaces a page's links to its stylesheet and script with their contents.
func inline(page string, html []byte) ([]byte, error) {
	var failed error
	replace := func(link *regexp.Regexp, before, after string) {
		html = link.ReplaceAllFunc(html, func(match []byte) []byte {
			target := filepath.Join(filepath.Dir(page), string(link.FindSubmatch(match)[1]))
			code, err := bundle(target, filepath.Dir(page))
			if err != nil {
				failed = errors.Join(failed, err)
			}
			return []byte(before + code + after)
		})
	}
	replace(stylesheet, "<style>", "</style>")
	// A plain script at the end of the page, not a module: browsers hold modules
	// back, so visitors would first see the page unfinished. Modules are strict by
	// nature, and a plain script has to ask for it.
	replace(script, `<script>"use strict";`, "</script>")
	return html, failed
}

// bundle joins a script or stylesheet with everything it imports. Paths to fonts
// come out relative to pageDir, where the result ends up.
func bundle(entry, pageDir string) (string, error) {
	result := api.Build(api.BuildOptions{
		EntryPoints:       []string{entry},
		Bundle:            true,
		Format:            api.FormatIIFE,
		Charset:           api.CharsetUTF8,
		MinifySyntax:      true,
		MinifyWhitespace:  true,
		MinifyIdentifiers: true,
		Loader:            map[string]api.Loader{".woff2": api.LoaderFile},
		Outdir:            pageDir,
		EntryNames:        "[name]",
		AssetNames:        "fonts/[name]",
		LogLevel:          api.LogLevelWarning,
	})
	if len(result.Errors) > 0 {
		return "", fmt.Errorf("bundling %s failed", entry)
	}
	for _, file := range result.OutputFiles {
		if ext := path.Ext(file.Path); ext == ".js" || ext == ".css" {
			return strings.TrimSpace(string(file.Contents)), nil
		}
	}
	return "", fmt.Errorf("bundling %s gave no output", entry)
}

// stamp names this build after its contents, in the page and in the service
// worker. A changed worker is how installed copies learn of a new version, and
// the worker refuses a page from any other build.
func stamp(files map[string][]byte) error {
	hash := sha256.New()
	for _, name := range slices.Sorted(maps.Keys(files)) {
		fmt.Fprintln(hash, name, len(files[name]))
		hash.Write(files[name])
	}
	version := fmt.Sprintf("%x", hash.Sum(nil))[:12]
	for _, name := range []string{"index.html", "sw.js"} {
		stamped := strings.Replace(string(files[name]), placeholder, version, 1)
		if stamped == string(files[name]) {
			return fmt.Errorf("%s has no %s", name, placeholder)
		}
		files[name] = []byte(stamped)
	}
	return nil
}

func write(dir string, files map[string][]byte) error {
	if err := os.RemoveAll(dir); err != nil {
		return err
	}
	for name, data := range files {
		target := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(target, data, 0o644); err != nil {
			return err
		}
	}
	return nil
}
