package spool

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"sync"

	"github.com/digibranders/status-board/agent/internal/wire"
)

type entry struct {
	seq    uint64
	sample wire.Sample
}

// Spool is a bounded on-disk queue of metric samples.
type Spool struct {
	mu      sync.Mutex
	path    string
	max     int
	nextSeq uint64
	entries []entry
}

// Open opens or creates a spool in dir keeping at most max newest samples.
func Open(dir string, max int) (*Spool, error) {
	if max <= 0 {
		max = 120
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	s := &Spool{
		path: filepath.Join(dir, "samples.jsonl"),
		max:  max,
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Spool) load() error {
	f, err := os.Open(s.path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)
	for scanner.Scan() {
		line := scanner.Bytes()
		if len(line) == 0 {
			continue
		}
		var sample wire.Sample
		if err := json.Unmarshal(line, &sample); err != nil {
			continue
		}
		s.nextSeq++
		s.entries = append(s.entries, entry{seq: s.nextSeq, sample: sample})
	}
	if err := scanner.Err(); err != nil {
		return err
	}
	if len(s.entries) > s.max {
		s.entries = s.entries[len(s.entries)-s.max:]
	}
	return nil
}

// Add appends sample to the spool, dropping the oldest entry if max is exceeded.
func (s *Spool) Add(sample wire.Sample) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.nextSeq++
	s.entries = append(s.entries, entry{seq: s.nextSeq, sample: sample})
	if len(s.entries) > s.max {
		s.entries = s.entries[len(s.entries)-s.max:]
	}
	return s.flushLocked()
}

// Take returns up to n oldest samples and a commit function that removes them.
func (s *Spool) Take(n int) ([]wire.Sample, func()) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if n <= 0 || len(s.entries) == 0 {
		return nil, func() {}
	}
	if n > len(s.entries) {
		n = len(s.entries)
	}
	out := make([]wire.Sample, n)
	for i := 0; i < n; i++ {
		out[i] = s.entries[i].sample
	}
	maxSeq := s.entries[n-1].seq

	var once sync.Once
	commit := func() {
		once.Do(func() {
			s.mu.Lock()
			defer s.mu.Unlock()

			cut := 0
			for cut < len(s.entries) && s.entries[cut].seq <= maxSeq {
				cut++
			}
			if cut == 0 {
				return
			}
			s.entries = append([]entry(nil), s.entries[cut:]...)
			_ = s.flushLocked()
		})
	}
	return out, commit
}

func (s *Spool) flushLocked() error {
	tmp := s.path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	w := bufio.NewWriter(f)
	for _, e := range s.entries {
		line, err := json.Marshal(e.sample)
		if err != nil {
			f.Close()
			_ = os.Remove(tmp)
			return err
		}
		if _, err := w.Write(line); err != nil {
			f.Close()
			_ = os.Remove(tmp)
			return err
		}
		if err := w.WriteByte('\n'); err != nil {
			f.Close()
			_ = os.Remove(tmp)
			return err
		}
	}
	if err := w.Flush(); err != nil {
		f.Close()
		_ = os.Remove(tmp)
		return err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return os.Rename(tmp, s.path)
}
