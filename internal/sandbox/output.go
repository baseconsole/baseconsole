package sandbox

import "bytes"

// MaxOutputBytes is how much of each of stdout and stderr an exec keeps.
// Without a cap, one command printing in a loop fills the server's memory.
const MaxOutputBytes = 4 << 20

const truncatedNote = "\n[sandbox] output truncated"

// cappedBuffer keeps the first MaxOutputBytes written to it. It reports
// every write as successful so the command is not killed by a broken pipe.
type cappedBuffer struct {
	buf       bytes.Buffer
	truncated bool
}

func (c *cappedBuffer) Write(p []byte) (int, error) {
	n := len(p)
	if room := MaxOutputBytes - c.buf.Len(); len(p) > room {
		p, c.truncated = p[:room], true
	}
	c.buf.Write(p)
	return n, nil
}

func (c *cappedBuffer) WriteString(s string) (int, error) { return c.Write([]byte(s)) }

func (c *cappedBuffer) String() string {
	if c.truncated {
		return c.buf.String() + truncatedNote
	}
	return c.buf.String()
}
