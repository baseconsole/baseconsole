package sandbox

import (
	"context"
	"strings"
	"testing"
)

// A server running as root maps the sandbox to the host's root user, so
// these hold only because of how bwrap is invoked. Each probe writes back
// the value it read, so a regression does not change the host.
func TestSandboxCannotChangeHostKernelSettings(t *testing.T) {
	d := NewBwrapDriver(t.TempDir())
	if d.Available() != nil {
		t.Skip("bwrap not installed")
	}
	sb, err := d.Create(context.Background(), Spec{})
	if err != nil {
		t.Fatal(err)
	}
	const probe = `
grep CapEff /proc/self/status
(cat /proc/sys/kernel/core_pattern > /proc/sys/kernel/core_pattern) 2>/dev/null && echo ESCAPE-core_pattern
umount /proc 2>/dev/null && echo ESCAPE-umount
unshare -Urmpf sh -c 'mkdir -p /tmp/p && mount -t proc p /tmp/p && (cat /tmp/p/sys/kernel/core_pattern > /tmp/p/sys/kernel/core_pattern)' 2>/dev/null && echo ESCAPE-new-proc
echo done`
	res, err := d.Exec(context.Background(), sb.ID, ExecRequest{Cmd: []string{"sh", "-c", probe}})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(res.Stdout, "done") {
		t.Fatalf("probe did not run: %q %q", res.Stdout, res.Stderr)
	}
	if strings.Contains(res.Stdout, "ESCAPE") {
		t.Errorf("sandbox escaped:\n%s", res.Stdout)
	}
	if !strings.Contains(res.Stdout, "0000000000000000") {
		t.Errorf("sandbox holds capabilities:\n%s", res.Stdout)
	}
}
