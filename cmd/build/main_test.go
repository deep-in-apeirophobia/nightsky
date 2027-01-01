package main

import (
	"bytes"
	"regexp"
	"testing"
)

func TestBuild(t *testing.T) {
	files, err := build("../../web")
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"index.html", "guide/index.html"} {
		page := files[name]
		if stylesheet.Match(page) || script.Match(page) {
			t.Errorf("%s still links to a stylesheet or script", name)
		}
		for _, font := range regexp.MustCompile(`url\("\./([^"]+\.woff2)"\)`).FindAllSubmatch(page, -1) {
			if files[string(font[1])] == nil {
				t.Errorf("%s uses %s, which is not in the build", name, font[1])
			}
		}
	}
	if !bytes.Contains(files["index.html"], []byte("fonts/kalam.woff2")) {
		t.Error("index.html does not load its fonts")
	}

	// The worker looks for its own version in the page before it keeps a copy.
	version := regexp.MustCompile(`VERSION = '([0-9a-f]{12})'`).FindSubmatch(files["sw.js"])
	if version == nil {
		t.Fatal("sw.js has no version")
	}
	meta := `name="nightsky-app" content="` + string(version[1]) + `"`
	if !bytes.Contains(files["index.html"], []byte(meta)) {
		t.Errorf("index.html does not say %s", meta)
	}

	again, err := build("../../web")
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(files["sw.js"], again["sw.js"]) {
		t.Error("the same source gave another version")
	}
}
