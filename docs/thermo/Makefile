# Build the Noble Liquid Properties explainer. Figures: node figdata.js > /tmp/tfd.json && python3 figures.py /tmp/tfd.json
all: thermo.pdf
thermo.pdf: thermo.tex preamble.tex
	latexmk -pdf -interaction=nonstopmode -halt-on-error thermo.tex
figures:
	node figdata.js > /tmp/tfd.json && python3 figures.py /tmp/tfd.json
clean:
	latexmk -c thermo.tex
.PHONY: all figures clean
