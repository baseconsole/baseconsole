package sandbox

import (
	"context"
	"strings"
	"testing"
)

func TestExecOutputIsCapped(t *testing.T) {
	d := NewBwrapDriver(t.TempDir())
	if err := d.Available(); err != nil {
		t.Skip(err)
	}
	sb, err := d.Create(context.Background(), Spec{})
	if err != nil {
		t.Fatal(err)
	}
	res, err := d.Exec(context.Background(), sb.ID, ExecRequest{Cmd: []string{"sh", "-c", "head -c 6000000 /dev/zero; echo err >&2"}})
	if err != nil {
		t.Fatal(err)
	}
	if res.ExitCode != 0 || len(res.Stdout) != MaxOutputBytes+len(truncatedNote) || !strings.HasSuffix(res.Stdout, truncatedNote) {
		t.Fatalf("exit %d, %d bytes of stdout", res.ExitCode, len(res.Stdout))
	}
	if res.Stderr != "err\n" {
		t.Fatalf("stderr: %q", res.Stderr)
	}
}
