package main

import (
	"strings"
	"testing"
)

func TestListenPlan(t *testing.T) {
	for _, c := range []struct {
		addr          string
		unauth, allow bool
		want          string
		restrict, bad bool
	}{
		{addr: "", want: ":8080"},
		{addr: "0.0.0.0:80", want: "0.0.0.0:80"},
		{addr: "", unauth: true, want: "127.0.0.1:8080,[::1]:8080", restrict: true},
		{addr: ":9", unauth: true, want: "127.0.0.1:9,[::1]:9", restrict: true},
		{addr: "localhost:9", unauth: true, want: "localhost:9", restrict: true},
		{addr: "0.0.0.0:9", unauth: true, bad: true},
		{addr: "10.0.0.5:9", unauth: true, bad: true},
		{addr: "0.0.0.0:9", unauth: true, allow: true, want: "0.0.0.0:9"},
	} {
		got, restrict, err := listenPlan(c.addr, c.unauth, c.allow)
		if (err != nil) != c.bad || restrict != c.restrict || strings.Join(got, ",") != c.want {
			t.Errorf("%+v: got %v restrict=%v err=%v", c, got, restrict, err)
		}
	}
}
