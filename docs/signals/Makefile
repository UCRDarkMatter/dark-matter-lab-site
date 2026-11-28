# Build the signal-physics explainers. Figures: node figdata.js > /tmp/sfd.json && python3 figures.py /tmp/sfd.json; node kinfig.js > /tmp/kfd.json && python3 kin_figures.py /tmp/kfd.json
DOCS = gamma alpha alphan beta cherenkov kinematics
all: $(DOCS:=.pdf)
%.pdf: %.tex preamble.tex
	latexmk -pdf -interaction=nonstopmode -halt-on-error $<
figures:
	node figdata.js > /tmp/sfd.json && python3 figures.py /tmp/sfd.json
	node kinfig.js > /tmp/kfd.json && python3 kin_figures.py /tmp/kfd.json
clean:
	latexmk -c $(DOCS:=.tex)
.PHONY: all figures clean
