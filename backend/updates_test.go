package main

import (
	"encoding/binary"
	"os"
	"path/filepath"
	"testing"
	"time"
	"unicode/utf16"
)

func encodeUTF16LE(s string) []byte {
	units := utf16.Encode([]rune(s))
	buf := make([]byte, len(units)*2)
	for i, u := range units {
		binary.LittleEndian.PutUint16(buf[i*2:], u)
	}
	return buf
}

func TestExtractArkVersionFromRsrc(t *testing.T) {
	tests := []struct {
		name    string
		rsrc    []byte
		want    string
		wantErr bool
	}{
		{
			name: "directly aligned ArkVersion",
			rsrc: append(
				append(encodeUTF16LE("Changelist\x00885807\x00\x00"), encodeUTF16LE("ArkVersion\x00103.5\x00")...),
				encodeUTF16LE("VarFileInfo\x00")...,
			),
			want: "103.5",
		},
		{
			name: "4-byte padded ArkVersion",
			rsrc: encodeUTF16LE("prefix\x00ArkVersion\x00\x00103.12\x00suffix\x00"),
			want: "103.12",
		},
		{
			name:    "missing key",
			rsrc:    encodeUTF16LE("ProductVersion\x00103.5\x00"),
			wantErr: true,
		},
		{
			name:    "invalid version string",
			rsrc:    encodeUTF16LE("ArkVersion\x00not-a-version\x00"),
			wantErr: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got, err := extractArkVersionFromRsrc(tc.rsrc)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error, got %q", got)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.want {
				t.Fatalf("got %q, want %q", got, tc.want)
			}
		})
	}
}

func TestCompareArkVersions(t *testing.T) {
	tests := []struct {
		cur  string
		next string
		want string
	}{
		{"102.5", "103.5", "major"},
		{"103.4", "103.5", "minor"},
		{"103.5", "103.5", "none"},
		{"", "103.5", "minor"},
	}

	for _, tc := range tests {
		if got := CompareArkVersions(tc.cur, tc.next); got != tc.want {
			t.Errorf("CompareArkVersions(%q, %q) = %q, want %q", tc.cur, tc.next, got, tc.want)
		}
	}
}

func TestWaitForWorldSaveComplete(t *testing.T) {
	t.Run("ignores previous save before startOffset", func(t *testing.T) {
		dir := t.TempDir()
		logPath := filepath.Join(dir, "ShooterGame.log")
		initial := "[2026.12.19] World Save Complete. Took: 1.5\n"
		if err := os.WriteFile(logPath, []byte(initial), 0644); err != nil {
			t.Fatal(err)
		}
		if waitForWorldSaveComplete(logPath, int64(len(initial)), 120*time.Millisecond, 20*time.Millisecond) {
			t.Fatal("expected timeout when no new save line was written")
		}
	})

	t.Run("detects asynchronously appended save", func(t *testing.T) {
		dir := t.TempDir()
		logPath := filepath.Join(dir, "ShooterGame.log")
		initial := "[2026.12.19] Saving world...\n"
		if err := os.WriteFile(logPath, []byte(initial), 0644); err != nil {
			t.Fatal(err)
		}

		go func() {
			time.Sleep(50 * time.Millisecond)
			f, err := os.OpenFile(logPath, os.O_APPEND|os.O_WRONLY, 0644)
			if err != nil {
				return
			}
			_, _ = f.WriteString("[2026.12.19] World Save Complete. Took: 2.1\n")
			_ = f.Close()
		}()

		if !waitForWorldSaveComplete(logPath, int64(len(initial)), 500*time.Millisecond, 20*time.Millisecond) {
			t.Fatal("expected to detect appended World Save Complete line")
		}
	})

	t.Run("handles log rotation or truncation", func(t *testing.T) {
		dir := t.TempDir()
		logPath := filepath.Join(dir, "ShooterGame.log")
		rotated := "World Save Complete. Took: 1.0\n"
		if err := os.WriteFile(logPath, []byte(rotated), 0644); err != nil {
			t.Fatal(err)
		}

		// startOffset > current file size simulates truncation/rotation
		if !waitForWorldSaveComplete(logPath, 9999, 200*time.Millisecond, 20*time.Millisecond) {
			t.Fatal("expected to detect save line after log truncation/rotation")
		}
	})
}

func TestMatchesLocalDockerImage(t *testing.T) {
	tests := []struct {
		name          string
		inspectJSON   string
		remoteDigests []string
		wantMatch     bool
		wantErr       bool
	}{
		{
			name: "classic Docker JSON matches via RepoDigests",
			inspectJSON: `[{
				"Id": "sha256:1111111111111111",
				"RepoDigests": ["acekorneya/asa_server@sha256:546c68b3762bad4e27d36f5a9e15d5529843c50534391a483503a7c2cc234310"]
			}]`,
			remoteDigests: []string{"sha256:546c68b3762bad4e27d36f5a9e15d5529843c50534391a483503a7c2cc234310"},
			wantMatch:     true,
		},
		{
			name: "containerd store JSON matches via Descriptor.digest",
			inspectJSON: `[{
				"Id": "sha256:2222222222222222",
				"RepoDigests": [],
				"Descriptor": {"digest": "sha256:abcdef0123456789"}
			}]`,
			remoteDigests: []string{"sha256:abcdef0123456789"},
			wantMatch:     true,
		},
		{
			name: "multi-arch remote digests list matches one platform",
			inspectJSON: `[{
				"Id": "sha256:3333333333333333",
				"RepoDigests": ["acekorneya/asa_server@sha256:platformamd64"]
			}]`,
			remoteDigests: []string{"sha256:manifestindex", "sha256:platformamd64", "sha256:platformarm64"},
			wantMatch:     true,
		},
		{
			name: "mismatched digest returns false",
			inspectJSON: `[{
				"Id": "sha256:4444444444444444",
				"RepoDigests": ["acekorneya/asa_server@sha256:olddigest"]
			}]`,
			remoteDigests: []string{"sha256:newdigest"},
			wantMatch:     false,
		},
		{
			name:        "empty array returns error",
			inspectJSON: `[]`,
			wantErr:     true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			_, got, err := matchesLocalDockerImage([]byte(tc.inspectJSON), tc.remoteDigests)
			if tc.wantErr {
				if err == nil {
					t.Fatal("expected error, got nil")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if got != tc.wantMatch {
				t.Fatalf("got matched=%v, want %v", got, tc.wantMatch)
			}
		})
	}
}
